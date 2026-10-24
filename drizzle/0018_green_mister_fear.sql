CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE TABLE "knowledge_document_index" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"href" text NOT NULL,
	"folder" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"search_text" text DEFAULT '' NOT NULL,
	"normalized_text" text DEFAULT '' NOT NULL,
	"references" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reference_keys" text[] DEFAULT '{}' NOT NULL,
	"outgoing" text[] DEFAULT '{}' NOT NULL,
	"unresolved" text[] DEFAULT '{}' NOT NULL,
	"source_updated_at" text DEFAULT '' NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"revision" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "knowledge_index_dirty" (
	"document_id" text PRIMARY KEY NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "knowledge_index_state" (
	"id" integer PRIMARY KEY NOT NULL,
	"epoch" text DEFAULT gen_random_uuid()::text NOT NULL,
	"revision" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "knowledge_document_index_revision_idx" ON "knowledge_document_index" USING btree ("revision");--> statement-breakpoint
CREATE INDEX "knowledge_document_index_refs_idx" ON "knowledge_document_index" USING gin ("reference_keys");--> statement-breakpoint
CREATE INDEX "knowledge_document_index_search_idx" ON "knowledge_document_index" USING gin ("normalized_text" gin_trgm_ops);
--> statement-breakpoint
INSERT INTO knowledge_index_state (id) VALUES (1);
--> statement-breakpoint
CREATE FUNCTION enqueue_knowledge_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE payload jsonb; document_key text; source_id text;
BEGIN
  payload := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  IF TG_TABLE_NAME = 'knowledge_notes' THEN document_key := 'note:' || (payload->>'id');
  ELSIF TG_TABLE_NAME = 'journal_entries' THEN document_key := 'journal:' || (payload->>'id');
  ELSIF TG_TABLE_NAME = 'problem_solution_notes' THEN document_key := 'solution:' || (payload->>'problem_id');
  ELSE document_key := 'problem:' || (payload->>'id'); END IF;
  INSERT INTO knowledge_index_dirty (document_id) VALUES (document_key)
    ON CONFLICT (document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;
  IF TG_TABLE_NAME = 'problems' THEN
    source_id := payload->>'id';
    IF EXISTS (SELECT 1 FROM problem_solution_notes WHERE problem_id = source_id::integer) THEN
      INSERT INTO knowledge_index_dirty (document_id) VALUES ('solution:' || source_id)
        ON CONFLICT (document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER knowledge_notes_index_dirty AFTER INSERT OR UPDATE OR DELETE ON knowledge_notes FOR EACH ROW EXECUTE FUNCTION enqueue_knowledge_document();
--> statement-breakpoint
CREATE TRIGGER journal_entries_index_dirty AFTER INSERT OR UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION enqueue_knowledge_document();
--> statement-breakpoint
CREATE TRIGGER problem_solution_notes_index_dirty AFTER INSERT OR UPDATE OR DELETE ON problem_solution_notes FOR EACH ROW EXECUTE FUNCTION enqueue_knowledge_document();
--> statement-breakpoint
CREATE TRIGGER problems_index_dirty AFTER INSERT OR UPDATE OR DELETE ON problems FOR EACH ROW EXECUTE FUNCTION enqueue_knowledge_document();
--> statement-breakpoint
INSERT INTO knowledge_index_dirty (document_id)
SELECT 'note:' || id FROM knowledge_notes
UNION ALL SELECT 'journal:' || id FROM journal_entries
UNION ALL SELECT 'solution:' || problem_id FROM problem_solution_notes
UNION ALL SELECT 'problem:' || id FROM problems;

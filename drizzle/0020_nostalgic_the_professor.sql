CREATE TABLE "study_annotations" (
	"id" text PRIMARY KEY NOT NULL,
	"resource_id" text NOT NULL,
	"unit_id" text NOT NULL,
	"page" integer NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"color" text DEFAULT '#facc15' NOT NULL,
	"kind" text DEFAULT 'annotation' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_resources" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"source_url" text,
	"file_name" text,
	"byte_size" integer DEFAULT 0 NOT NULL,
	"page_count" integer,
	"outline_imported" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_units" (
	"id" text PRIMARY KEY NOT NULL,
	"resource_id" text NOT NULL,
	"parent_id" text,
	"title" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"page_start" integer,
	"page_end" integer,
	"source_url" text,
	"last_page" integer DEFAULT 1 NOT NULL,
	"last_seconds" integer DEFAULT 0 NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"blocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "study_annotations" ADD CONSTRAINT "study_annotations_resource_id_study_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."study_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_annotations" ADD CONSTRAINT "study_annotations_unit_id_study_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."study_units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_units" ADD CONSTRAINT "study_units_resource_id_study_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."study_resources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_annotations_resource_idx" ON "study_annotations" USING btree ("resource_id");--> statement-breakpoint
CREATE INDEX "study_units_resource_idx" ON "study_units" USING btree ("resource_id");
--> statement-breakpoint
CREATE FUNCTION enqueue_study_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE payload jsonb;
BEGIN
  payload := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  INSERT INTO knowledge_index_dirty(document_id) VALUES ('study:' || (payload->>'id'))
    ON CONFLICT(document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER study_units_index_dirty AFTER INSERT OR DELETE OR UPDATE OF title, blocks, tags, resource_id ON study_units FOR EACH ROW EXECUTE FUNCTION enqueue_study_document();
--> statement-breakpoint
CREATE FUNCTION enqueue_study_resource() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO knowledge_index_dirty(document_id) SELECT 'study:' || id FROM study_units WHERE resource_id = NEW.id
    ON CONFLICT(document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER study_resources_index_dirty AFTER UPDATE OF title, topic ON study_resources FOR EACH ROW EXECUTE FUNCTION enqueue_study_resource();

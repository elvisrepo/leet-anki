-- Progress fields remain the source of truth. Queue their searchable projection
-- on every write, including restores and browser captures.
CREATE FUNCTION enqueue_problem_notes() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source_id integer;
BEGIN
  IF TG_TABLE_NAME = 'progress' THEN
    source_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.problem_id ELSE NEW.problem_id END;
  ELSE
    source_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  END IF;
  INSERT INTO knowledge_index_dirty(document_id) VALUES ('problem-note:' || source_id)
    ON CONFLICT(document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER progress_notes_index_dirty AFTER INSERT OR UPDATE OR DELETE ON progress FOR EACH ROW EXECUTE FUNCTION enqueue_problem_notes();
--> statement-breakpoint
CREATE TRIGGER problems_notes_index_dirty AFTER UPDATE OR DELETE ON problems FOR EACH ROW EXECUTE FUNCTION enqueue_problem_notes();
--> statement-breakpoint
INSERT INTO knowledge_index_dirty(document_id)
SELECT 'problem-note:' || problem_id FROM progress
ON CONFLICT(document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;

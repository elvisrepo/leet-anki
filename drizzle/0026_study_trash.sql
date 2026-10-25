ALTER TABLE "study_resources" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "study_units" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "study_units" ADD COLUMN "note_revision" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
DROP TRIGGER study_units_index_dirty ON study_units;
--> statement-breakpoint
CREATE TRIGGER study_units_index_dirty AFTER INSERT OR DELETE OR UPDATE OF title, blocks, tags, resource_id, deleted_at ON study_units FOR EACH ROW EXECUTE FUNCTION enqueue_study_document();
--> statement-breakpoint
DROP TRIGGER study_resources_index_dirty ON study_resources;
--> statement-breakpoint
CREATE TRIGGER study_resources_index_dirty AFTER UPDATE OF title, topic, deleted_at ON study_resources FOR EACH ROW EXECUTE FUNCTION enqueue_study_resource();

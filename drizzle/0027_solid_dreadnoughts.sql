ALTER TABLE "study_resources" ADD COLUMN "topic_id" text;--> statement-breakpoint
ALTER TABLE "study_resources" ADD COLUMN "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "study_resources" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "study_resources" ADD COLUMN "completed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "study_resources" ADD CONSTRAINT "study_resources_topic_id_study_resources_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."study_resources"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
INSERT INTO study_resources (id, title, kind)
SELECT gen_random_uuid()::text, trim(topic), 'topic'
FROM study_resources WHERE deleted_at IS NULL AND trim(topic) <> ''
GROUP BY trim(topic);
--> statement-breakpoint
INSERT INTO study_units (id, resource_id, title, sort_order)
SELECT gen_random_uuid()::text, id, 'Overview notes', -1
FROM study_resources WHERE kind = 'topic';
--> statement-breakpoint
UPDATE study_resources AS material SET topic_id = parent.id
FROM study_resources AS parent
WHERE parent.kind = 'topic' AND material.kind <> 'topic'
AND material.deleted_at IS NULL AND trim(material.topic) = parent.title;
--> statement-breakpoint
WITH ordered AS (
  SELECT id, ((row_number() OVER (PARTITION BY topic_id ORDER BY created_at, id) - 1) * 1024)::integer AS position
  FROM study_resources WHERE kind <> 'topic'
)
UPDATE study_resources AS material SET sort_order = ordered.position FROM ordered WHERE material.id = ordered.id;

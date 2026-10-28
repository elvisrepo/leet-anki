CREATE TABLE "recall_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"note_id" text,
	"study_unit_id" text,
	"annotation_id" text,
	"block_id" text,
	"page" integer,
	"seconds" integer,
	"video_id" text,
	"source_title" text NOT NULL,
	"schedule" jsonb NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"suspended" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recall_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"rating" text NOT NULL,
	"previous_version" integer NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"reviewed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recall_cards" ADD CONSTRAINT "recall_cards_note_id_knowledge_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."knowledge_notes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recall_cards" ADD CONSTRAINT "recall_cards_study_unit_id_study_units_id_fk" FOREIGN KEY ("study_unit_id") REFERENCES "public"."study_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recall_cards" ADD CONSTRAINT "recall_cards_annotation_id_study_annotations_id_fk" FOREIGN KEY ("annotation_id") REFERENCES "public"."study_annotations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recall_reviews" ADD CONSTRAINT "recall_reviews_card_id_recall_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."recall_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recall_cards_due_idx" ON "recall_cards" USING btree ("suspended","due_at");--> statement-breakpoint
CREATE INDEX "recall_cards_note_idx" ON "recall_cards" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "recall_cards_unit_idx" ON "recall_cards" USING btree ("study_unit_id");--> statement-breakpoint
CREATE INDEX "recall_reviews_card_idx" ON "recall_reviews" USING btree ("card_id","reviewed_at");
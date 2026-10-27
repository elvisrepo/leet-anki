CREATE TABLE "learning_mistakes" (
	"id" text PRIMARY KEY NOT NULL,
	"problem_id" integer NOT NULL,
	"attempt_id" integer,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"follow_up" text NOT NULL,
	"note_id" text,
	"practice_problem_id" integer,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "learning_mistakes" ADD CONSTRAINT "learning_mistakes_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_mistakes" ADD CONSTRAINT "learning_mistakes_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_mistakes" ADD CONSTRAINT "learning_mistakes_note_id_knowledge_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."knowledge_notes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_mistakes" ADD CONSTRAINT "learning_mistakes_practice_problem_id_problems_id_fk" FOREIGN KEY ("practice_problem_id") REFERENCES "public"."problems"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "learning_mistakes_problem_idx" ON "learning_mistakes" USING btree ("problem_id");--> statement-breakpoint
CREATE INDEX "learning_mistakes_attempt_idx" ON "learning_mistakes" USING btree ("attempt_id");--> statement-breakpoint
CREATE INDEX "learning_mistakes_open_idx" ON "learning_mistakes" USING btree ("resolved_at");
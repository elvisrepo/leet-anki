CREATE TABLE "attempt_recordings" (
	"id" serial PRIMARY KEY NOT NULL,
	"problem_id" integer NOT NULL,
	"attempt_id" integer,
	"mime_type" text NOT NULL,
	"duration_seconds" integer NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attempt_recordings_attempt_unique" UNIQUE("attempt_id")
);
--> statement-breakpoint
ALTER TABLE "attempt_recordings" ADD CONSTRAINT "attempt_recordings_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempt_recordings" ADD CONSTRAINT "attempt_recordings_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attempt_recordings_problem_idx" ON "attempt_recordings" USING btree ("problem_id");
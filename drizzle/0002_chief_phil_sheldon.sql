CREATE TABLE "reminder_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"study_date" date NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"due_count" integer NOT NULL,
	CONSTRAINT "reminder_log_study_date_unique" UNIQUE("study_date")
);

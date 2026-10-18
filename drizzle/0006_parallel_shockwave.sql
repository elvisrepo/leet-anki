CREATE TABLE "problem_descriptions" (
	"problem_id" integer PRIMARY KEY NOT NULL,
	"html" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "problem_descriptions" ADD CONSTRAINT "problem_descriptions_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;
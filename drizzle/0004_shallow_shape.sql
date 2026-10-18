CREATE TABLE "design_boards" (
	"problem_id" integer PRIMARY KEY NOT NULL,
	"scene" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "problems" ADD COLUMN "interview_prompts" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "design_boards" ADD CONSTRAINT "design_boards_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;
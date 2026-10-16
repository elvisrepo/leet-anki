CREATE TYPE "public"."difficulty" AS ENUM('easy', 'medium', 'hard');--> statement-breakpoint
CREATE TYPE "public"."outcome" AS ENUM('independent', 'hints', 'solution', 'fail');--> statement-breakpoint
CREATE TYPE "public"."status" AS ENUM('not_started', 'attempted', 'solved', 'mastered');--> statement-breakpoint
CREATE TABLE "attempts" (
	"id" serial PRIMARY KEY NOT NULL,
	"problem_id" integer NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"study_date" date NOT NULL,
	"outcome" "outcome" NOT NULL,
	"duration_seconds" integer,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "problems" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"difficulty" "difficulty" NOT NULL,
	"topic_id" integer NOT NULL,
	"order_in_topic" integer NOT NULL,
	"leetcode_url" text NOT NULL,
	"neetcode_url" text,
	"is_premium" boolean DEFAULT false NOT NULL,
	"pattern_tags" text[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "problems_slug_unique" UNIQUE("slug"),
	CONSTRAINT "problems_topic_order_unique" UNIQUE("topic_id","order_in_topic")
);
--> statement-breakpoint
CREATE TABLE "progress" (
	"problem_id" integer PRIMARY KEY NOT NULL,
	"status" "status" DEFAULT 'not_started' NOT NULL,
	"first_attempt_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"solved_at" timestamp with time zone,
	"next_review_date" date,
	"success_streak" integer DEFAULT 0 NOT NULL,
	"total_attempts" integer DEFAULT 0 NOT NULL,
	"last_outcome" "outcome",
	"key_insight" text,
	"common_mistake" text,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"timezone" text DEFAULT 'America/Los_Angeles' NOT NULL,
	"daily_new_target" integer DEFAULT 2 NOT NULL,
	"daily_review_cap" integer DEFAULT 20 NOT NULL,
	"theme" text DEFAULT 'dark' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "topics_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problems" ADD CONSTRAINT "problems_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress" ADD CONSTRAINT "progress_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attempts_problem_idx" ON "attempts" USING btree ("problem_id","attempted_at");--> statement-breakpoint
CREATE INDEX "attempts_study_date_idx" ON "attempts" USING btree ("study_date");--> statement-breakpoint
CREATE INDEX "progress_next_review_date_idx" ON "progress" USING btree ("next_review_date");
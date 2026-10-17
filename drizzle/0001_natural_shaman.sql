ALTER TABLE "progress" ADD COLUMN "ease_factor" real DEFAULT 2.5 NOT NULL;--> statement-breakpoint
ALTER TABLE "progress" ADD COLUMN "interval_days" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "progress" ADD COLUMN "repetitions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "scheduler" text DEFAULT 'ladder' NOT NULL;
--> statement-breakpoint
-- T405 backfill plan: when switching to the SM-2 scheduler, seed its state from
-- the ladder data instead of a cold start — keep next_review_date as-is, derive
-- the interval from the scheduled gap and the repetition count from the streak.
UPDATE "progress" SET
  interval_days = GREATEST(COALESCE("next_review_date" - COALESCE("last_attempt_at"::date, "first_attempt_at"::date), 0), 0),
  repetitions = LEAST("success_streak", 3)
WHERE "total_attempts" > 0;
CREATE TABLE "attempt_insight_artifacts" (
	"insight_id" text NOT NULL,
	"id" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"hash" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	CONSTRAINT "attempt_insight_artifacts_insight_id_id_pk" PRIMARY KEY("insight_id","id")
);
--> statement-breakpoint
CREATE TABLE "attempt_insights" (
	"id" text PRIMARY KEY NOT NULL,
	"attempt_id" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"model" text NOT NULL,
	"fingerprint" text NOT NULL,
	"generation" text DEFAULT 'original' NOT NULL,
	"input" jsonb NOT NULL,
	"result" jsonb,
	"error" text,
	"usage" jsonb,
	"claim_token" text,
	"lease_until" timestamp with time zone,
	"cancel_requested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "attempt_insights_request_unique" UNIQUE("attempt_id","fingerprint","generation")
);
--> statement-breakpoint
CREATE TABLE "insight_daily_usage" (
	"day" date PRIMARY KEY NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	"last_requested_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "insight_worker_health" (
	"id" text PRIMARY KEY NOT NULL,
	"heartbeat_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attempt_insight_artifacts" ADD CONSTRAINT "attempt_insight_artifacts_insight_id_attempt_insights_id_fk" FOREIGN KEY ("insight_id") REFERENCES "public"."attempt_insights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempt_insights" ADD CONSTRAINT "attempt_insights_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attempt_insights_active_unique" ON "attempt_insights" USING btree ("attempt_id") WHERE "attempt_insights"."status" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "attempt_insights_queue_idx" ON "attempt_insights" USING btree ("status","created_at");
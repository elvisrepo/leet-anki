ALTER TABLE "journal_entries" ADD COLUMN "tags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;
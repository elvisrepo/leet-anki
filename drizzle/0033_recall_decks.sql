ALTER TABLE "recall_cards" ADD COLUMN "deck" text DEFAULT 'General' NOT NULL;--> statement-breakpoint
ALTER TABLE "recall_cards" ADD COLUMN "tags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "recall_cards" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "recall_cards" ADD COLUMN "import_key" text;--> statement-breakpoint
CREATE INDEX "recall_cards_deck_idx" ON "recall_cards" USING btree ("deck");--> statement-breakpoint
ALTER TABLE "recall_cards" ADD CONSTRAINT "recall_cards_import_key_unique" UNIQUE("import_key");
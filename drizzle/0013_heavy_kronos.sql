ALTER TABLE "attempts" ADD COLUMN "design_review" jsonb;--> statement-breakpoint
ALTER TABLE "problems" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "problems" ADD COLUMN "reference_images" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "attempt_recordings" ALTER COLUMN "bytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attempt_recordings" ADD COLUMN "file_name" text;--> statement-breakpoint
ALTER TABLE "attempt_recordings" ADD COLUMN "byte_size" integer;--> statement-breakpoint
ALTER TABLE "attempt_recordings" ADD CONSTRAINT "attempt_recordings_file_name_unique" UNIQUE("file_name");
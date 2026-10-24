CREATE TABLE "knowledge_note_pins" (
	"note_id" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "knowledge_note_pins" ADD CONSTRAINT "knowledge_note_pins_note_id_knowledge_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."knowledge_notes"("id") ON DELETE cascade ON UPDATE no action;
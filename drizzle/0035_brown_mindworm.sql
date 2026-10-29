ALTER TABLE "knowledge_document_index" ADD COLUMN "search_fragments" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
-- Reuse the incremental queue to populate locations once for existing documents.
INSERT INTO knowledge_index_dirty (document_id, generation)
SELECT id, 1 FROM knowledge_document_index WHERE NOT deleted
ON CONFLICT (document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;

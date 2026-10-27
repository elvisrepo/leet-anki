-- Reuse each topic's first notes document as its shared notebook. Copy earlier
-- material notes non-destructively, keeping the originals and their stable IDs.
WITH notebooks AS (
  SELECT DISTINCT ON (u.resource_id) u.id, u.resource_id, u.blocks
  FROM study_units u JOIN study_resources topic ON topic.id = u.resource_id
  WHERE topic.kind = 'topic' AND topic.deleted_at IS NULL AND u.deleted_at IS NULL
  ORDER BY u.resource_id, u.sort_order, u.id
), source_groups AS (
  SELECT notebook.id AS notebook_id, material.sort_order AS material_order,
    material.id AS material_id, source.sort_order AS unit_order, source.id AS unit_id,
    jsonb_build_array(jsonb_build_object('id', gen_random_uuid()::text, 'type', 'text',
      'text', '## ' || material.title || ' · ' || source.title || E'\n\n[Earlier material notes](/study/' || material.id || '?unit=' || source.id || E'&notes=material)\n\n'))
    || (SELECT jsonb_agg(block.value || jsonb_build_object('id', gen_random_uuid()::text) ORDER BY block.ordinality)
        FROM jsonb_array_elements(source.blocks) WITH ORDINALITY AS block(value, ordinality)) AS blocks
  FROM notebooks notebook
  JOIN study_resources material ON material.topic_id = notebook.resource_id AND material.deleted_at IS NULL
  JOIN study_units source ON source.resource_id = material.id AND source.deleted_at IS NULL
  WHERE jsonb_array_length(source.blocks) > 0
), combined AS (
  SELECT notebook.id, notebook.blocks || jsonb_agg(block.value ORDER BY source.material_order, source.material_id, source.unit_order, source.unit_id, block.ordinality) AS blocks
  FROM notebooks notebook JOIN source_groups source ON source.notebook_id = notebook.id
  CROSS JOIN LATERAL jsonb_array_elements(source.blocks) WITH ORDINALITY AS block(value, ordinality)
  GROUP BY notebook.id, notebook.blocks
)
UPDATE study_units notes SET blocks = combined.blocks, note_revision = notes.note_revision + 1, updated_at = now()
FROM combined WHERE notes.id = combined.id
-- Oversized collections remain available as earlier notes; do not create an
-- invalid notebook or discard blocks to fit the editor's existing limits.
AND jsonb_array_length(combined.blocks) <= 200
AND octet_length(combined.blocks::text) <= 10000000;
--> statement-breakpoint
UPDATE study_units notes SET title = 'Topic notes'
FROM study_resources topic WHERE notes.resource_id = topic.id AND topic.kind = 'topic' AND notes.title = 'Overview notes';
--> statement-breakpoint
INSERT INTO knowledge_index_dirty(document_id)
SELECT 'study:' || u.id FROM study_units u JOIN study_resources r ON r.id = u.resource_id WHERE r.topic_id IS NOT NULL
ON CONFLICT(document_id) DO UPDATE SET generation = knowledge_index_dirty.generation + 1;

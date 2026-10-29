import { createHash } from 'node:crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from './db/client';
import { knowledgeFolders, knowledgeNotes, journalAssets, studyResources, studyUnits } from './db/schema';
import { IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, validateBlocks, type JournalBlock } from './journal';
import { flushKnowledgeIndex } from './knowledge-index';

export async function captureTopics() {
  return db.select({ id: studyResources.id, title: studyResources.title }).from(studyResources)
    .where(and(eq(studyResources.kind, 'topic'), isNull(studyResources.deletedAt))).orderBy(asc(studyResources.title), asc(studyResources.id));
}

export async function saveQuickCapture(input: { id: string; title: string; text: string; topicId: string; image?: { mime: string; bytes: Buffer } }) {
  if (!/^[a-f0-9-]{36}$/i.test(input.id) || typeof input.title !== 'string' || input.title.length > 200 || typeof input.text !== 'string' || input.text.length > 100_000 || typeof input.topicId !== 'string' || input.topicId.length > 80) throw new Error('Invalid capture. Keep text under 100,000 characters.');
  if (!input.text.trim() && !input.image) throw new Error('Add some text, a link, or an image first.');
  if (input.image) {
    if (!IMAGE_MIME_TYPES.includes(input.image.mime) || !input.image.bytes.length || input.image.bytes.length > MAX_IMAGE_BYTES) throw new Error('Choose a PNG, JPEG, WebP, GIF, or AVIF image under 5 MB.');
    try {
      const meta = await sharp(input.image.bytes, { limitInputPixels: 40_000_000 }).metadata();
      if (!meta.width || !meta.height || meta.width * meta.height > 40_000_000 || !['png', 'jpeg', 'webp', 'gif', 'heif', 'avif'].includes(meta.format!)) throw new Error();
    } catch { throw new Error('This image cannot be read. Try another screenshot.'); }
  }
  const title = input.title.trim() || input.text.trim().split('\n')[0].slice(0, 80) || 'Captured image';
  const blockTitle = title.slice(0, 120).trim();
  const marker = `capture-${input.id}`;
  const imageId = input.image ? `capimg-${input.id}-${createHash('sha256').update(input.image.mime).update(input.image.bytes).digest('hex').slice(0, 16)}` : null;
  function sameCapture(blocks: JournalBlock[]) {
    const index = blocks.findIndex(block => block.id === marker), block = blocks[index];
    if (block?.type !== 'text' || block.text !== input.text.trim() || block.title !== blockTitle || (imageId ? blocks[index + 1]?.id !== imageId : blocks[index + 1]?.id.startsWith('capimg-'))) throw new Error('This capture was already saved with different content. Keep this draft as a new capture.');
  }
  const href = await db.transaction(async (tx) => {
    // Retries of the same capture serialize, including those from a second window.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${input.id}, 927))`);
    let existing: JournalBlock[] = [], unitId: string | undefined;
    if (input.topicId) {
      const [topic] = await tx.select({ id: studyResources.id }).from(studyResources).where(and(eq(studyResources.id, input.topicId), eq(studyResources.kind, 'topic'), isNull(studyResources.deletedAt))).for('update');
      if (!topic) throw new Error('This topic was deleted. Choose another destination.');
      const [unit] = await tx.select({ id: studyUnits.id, blocks: studyUnits.blocks }).from(studyUnits).where(and(eq(studyUnits.resourceId, topic.id), isNull(studyUnits.deletedAt))).orderBy(asc(studyUnits.sortOrder), asc(studyUnits.id)).limit(1).for('update');
      if (!unit) throw new Error('Restore the topic notebook before adding a capture.');
      existing = unit.blocks; unitId = unit.id;
      if (existing.some(block => block.id === marker)) { sameCapture(existing); return `/study/${encodeURIComponent(topic.id)}?unit=${encodeURIComponent(unit.id)}&focus=${encodeURIComponent(`block:${marker}`)}`; }
    } else {
      const [note] = await tx.select({ blocks: knowledgeNotes.blocks, deletedAt: knowledgeNotes.deletedAt }).from(knowledgeNotes).where(eq(knowledgeNotes.id, input.id));
      if (note) {
        if (note.deletedAt || !note.blocks.some(block => block.id === marker)) throw new Error('This capture was changed or moved to Trash. Start a new capture.');
        sameCapture(note.blocks);
        return `/notes/${input.id}`;
      }
    }
    const blocks: JournalBlock[] = [{ id: marker, type: 'text', title: blockTitle, text: input.text.trim() }];
    if (input.image) {
      const [asset] = await tx.insert(journalAssets).values({ mimeType: input.image.mime, bytes: input.image.bytes }).returning({ id: journalAssets.id });
      blocks.push({ id: imageId!, type: 'image', assetId: asset.id });
    }
    const valid = validateBlocks([...existing, ...blocks]);
    if (!valid.ok) throw new Error(valid.error);
    if (unitId) {
      await tx.update(studyUnits).set({ blocks: valid.blocks, updatedAt: new Date() }).where(eq(studyUnits.id, unitId));
      return `/study/${encodeURIComponent(input.topicId)}?unit=${encodeURIComponent(unitId)}&focus=${encodeURIComponent(`block:${marker}`)}`;
    }
    await tx.insert(knowledgeFolders).values({ path: 'Inbox' }).onConflictDoNothing();
    await tx.insert(knowledgeNotes).values({ id: input.id, title, folder: 'Inbox', blocks: valid.blocks });
    return `/notes/${input.id}`;
  });
  await flushKnowledgeIndex();
  return href;
}

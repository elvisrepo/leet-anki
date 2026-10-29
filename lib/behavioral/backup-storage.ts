import { db } from '../db/client';
import { behavioralAttempts, behavioralQuestions, behavioralStories, behavioralStoryQuestions } from '../db/schema';
import type { BehavioralBackup } from './backup';
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function exportBehavioral(): Promise<BehavioralBackup> {
  const [stories, questions, links, attempts] = await Promise.all([db.select().from(behavioralStories), db.select().from(behavioralQuestions), db.select().from(behavioralStoryQuestions), db.select().from(behavioralAttempts)]);
  return { stories, questions, links, attempts: attempts.map(({ fileName, ...row }) => { void fileName; return { ...row, createdAt: row.createdAt.toISOString() }; }) };
}
export async function restoreBehavioral(tx: Transaction, backup: BehavioralBackup, assetIds: Map<number, number>, recordings?: Map<string, { fileName: string }>) {
  const removed = await tx.select({ fileName: behavioralAttempts.fileName }).from(behavioralAttempts);
  await tx.delete(behavioralStoryQuestions); await tx.delete(behavioralStories); await tx.delete(behavioralQuestions); await tx.delete(behavioralAttempts);
  for (const row of backup.questions) await tx.insert(behavioralQuestions).values(row);
  for (const row of backup.stories) await tx.insert(behavioralStories).values(row);
  for (const row of backup.links) await tx.insert(behavioralStoryQuestions).values(row);
  for (const row of backup.attempts) {
    const storySnapshot = row.storySnapshot ? { ...row.storySnapshot, blocks: row.storySnapshot.blocks.map((block) => block.type === 'image' ? { ...block, assetId: assetIds.get(block.assetId) ?? block.assetId } : block) } : null;
    await tx.insert(behavioralAttempts).values({ ...row, storySnapshot, fileName: recordings?.get(row.id)?.fileName ?? null, createdAt: new Date(row.createdAt) });
  }
  return removed.flatMap((row) => row.fileName ?? []);
}

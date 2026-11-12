import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import { behavioralAttempts, behavioralQuestions, behavioralStories, behavioralStoryQuestions, knowledgeNotes } from '../db/schema';
import { getKnowledgeNote } from '../knowledge-queries';
import { QUESTIONS, LEGACY_QUESTIONS, type BehavioralQuestion, type BehavioralLevel, type SelfReview, type StorySnapshot, type FocusId } from './catalog';

export async function listBehavioralQuestions(includeLegacy = false): Promise<BehavioralQuestion[]> {
  const custom = await db.select().from(behavioralQuestions).orderBy(asc(behavioralQuestions.title));
  return [...QUESTIONS, ...(includeLegacy ? LEGACY_QUESTIONS : []), ...custom.map((row) => ({ ...row, focus: row.focus as FocusId[], kind: row.kind as BehavioralQuestion['kind'], sourceUrl: null, custom: true }))];
}
export async function getBehavioralQuestion(id: string) { return (await listBehavioralQuestions(true)).find((q) => q.id === id) ?? null; }
export async function listBehavioralStories() {
  const rows = await db.select({ id: knowledgeNotes.id, title: knowledgeNotes.title, tags: knowledgeNotes.tags, updatedAt: knowledgeNotes.updatedAt, level: behavioralStories.level, ready: behavioralStories.ready }).from(behavioralStories).innerJoin(knowledgeNotes, eq(knowledgeNotes.id, behavioralStories.noteId)).where(isNull(knowledgeNotes.deletedAt)).orderBy(desc(knowledgeNotes.updatedAt));
  const links = await db.select().from(behavioralStoryQuestions);
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString(), level: row.level as BehavioralLevel, questionIds: links.filter((link) => link.noteId === row.id).map((link) => link.questionId) }));
}
export type BehavioralStory = Awaited<ReturnType<typeof listBehavioralStories>>[number];
export async function getBehavioralStory(id: string) {
  const [rows, note] = await Promise.all([db.select().from(behavioralStories).where(eq(behavioralStories.noteId, id)), getKnowledgeNote(id)]);
  const row = rows[0]; if (!row || !note) return null;
  const links = await db.select({ questionId: behavioralStoryQuestions.questionId }).from(behavioralStoryQuestions).where(eq(behavioralStoryQuestions.noteId, id));
  const story: BehavioralStory = { id: note.id, title: note.title, tags: note.tags, updatedAt: note.updatedAt, level: row.level as BehavioralLevel, ready: row.ready, questionIds: links.map((link) => link.questionId) };
  return { story, note };
}

export async function listBehavioralAttempts(questionId?: string) {
  // Audio and snapshots load only when the attempt is opened.
  const rows = await db.select({ id: behavioralAttempts.id, questionId: behavioralAttempts.questionId, questionTitle: behavioralAttempts.questionTitle, targetLevel: behavioralAttempts.targetLevel, durationSeconds: behavioralAttempts.durationSeconds, company: behavioralAttempts.company, review: behavioralAttempts.review, hasAudio: behavioralAttempts.fileName, createdAt: behavioralAttempts.createdAt }).from(behavioralAttempts).where(questionId ? eq(behavioralAttempts.questionId, questionId) : undefined).orderBy(desc(behavioralAttempts.createdAt)).limit(100);
  return rows.map((row) => ({ ...row, hasAudio: !!row.hasAudio, createdAt: row.createdAt.toISOString() }));
}
export type BehavioralAttemptSummary = Awaited<ReturnType<typeof listBehavioralAttempts>>[number];
export async function getBehavioralAttempt(id: string) {
  const [row] = await db.select().from(behavioralAttempts).where(eq(behavioralAttempts.id, id));
  return row ?? null;
}
export async function insertBehavioralAttempt(input: { id: string; questionId: string; questionTitle: string; questionFocus: string[]; storySnapshot: StorySnapshot | null; targetLevel: BehavioralLevel; company: string; durationSeconds: number; fileName: string; mimeType: string; byteSize: number }) {
  const note = input.storySnapshot ? await getKnowledgeNote(input.storySnapshot.id) : null;
  return db.insert(behavioralAttempts).values({ ...input, storyId: note?.id ?? null }).onConflictDoNothing().returning({ id: behavioralAttempts.id });
}
export async function setBehavioralReview(id: string, review: SelfReview) {
  return (await db.update(behavioralAttempts).set({ review }).where(eq(behavioralAttempts.id, id)).returning({ id: behavioralAttempts.id })).length > 0;
}
export async function linkBehavioralStory(noteId: string, questionId: string, linked: boolean) {
  if (!await getBehavioralStory(noteId) || !await getBehavioralQuestion(questionId)) throw new Error('Story or question no longer exists.');
  if (linked) await db.insert(behavioralStoryQuestions).values({ noteId, questionId }).onConflictDoNothing();
  else await db.delete(behavioralStoryQuestions).where(and(eq(behavioralStoryQuestions.noteId, noteId), eq(behavioralStoryQuestions.questionId, questionId)));
}

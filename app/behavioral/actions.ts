'use server';
import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/client';
import { behavioralAttempts, behavioralQuestions, behavioralStories, knowledgeFolders, knowledgeNotes } from '@/lib/db/schema';
import { normalizeTags } from '@/lib/knowledge';
import { getKnowledgeNote } from '@/lib/knowledge-queries';
import { flushKnowledgeIndex } from '@/lib/knowledge-index';
import { deleteRecordingFile } from '@/lib/recording-storage';
import { LEVELS, storyTemplate, validFocus, validReview, type BehavioralLevel, type SelfReview, type StorySnapshot } from '@/lib/behavioral/catalog';
import { getBehavioralAttempt, getBehavioralStory, linkBehavioralStory, setBehavioralReview } from '@/lib/behavioral/queries';
import { requireAppAccess } from '@/lib/require-app-access';

export async function createBehavioralStory(input: { title: string; template: 'star' | 'introduction' | 'motivation'; tags: string[]; level: BehavioralLevel; noteId?: string }) {
  await requireAppAccess();
  if (!input || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200 || !['star', 'introduction', 'motivation'].includes(input.template) || !LEVELS.includes(input.level) || !Array.isArray(input.tags) || input.tags.some((tag) => typeof tag !== 'string')) return { ok: false as const, error: 'Enter a title and valid story details.' };
  try {
    const id = input.noteId || crypto.randomUUID();
    if (input.noteId && !await getKnowledgeNote(input.noteId)) return { ok: false as const, error: 'Choose an existing active note.' };
    await db.transaction(async (tx) => {
      if (!input.noteId) {
        await tx.insert(knowledgeFolders).values({ path: 'Behavioral/Stories' }).onConflictDoNothing();
        await tx.insert(knowledgeNotes).values({ id, title: input.title.trim(), folder: 'Behavioral/Stories', tags: normalizeTags(['behavioral', ...input.tags]), blocks: storyTemplate(input.template) });
      }
      await tx.insert(behavioralStories).values({ noteId: id, level: input.level }).onConflictDoNothing();
    });
    await flushKnowledgeIndex(); revalidatePath('/behavioral');
    return { ok: true as const, id };
  } catch { return { ok: false as const, error: 'Could not create the story. Try again.' }; }
}
export async function updateBehavioralStory(id: string, level: BehavioralLevel, ready: boolean) {
  await requireAppAccess();
  if (!LEVELS.includes(level) || typeof ready !== 'boolean' || !await getBehavioralStory(id)) return { ok: false as const, error: 'Story no longer exists.' };
  await db.update(behavioralStories).set({ level, ready }).where(eq(behavioralStories.noteId, id)); revalidatePath('/behavioral');
  return { ok: true as const };
}
export async function setStoryQuestionLink(noteId: string, questionId: string, linked: boolean) {
  await requireAppAccess();
  if (typeof linked !== 'boolean') return { ok: false as const, error: 'Invalid link.' };
  try { await linkBehavioralStory(noteId, questionId, linked); revalidatePath('/behavioral'); return { ok: true as const }; }
  catch { return { ok: false as const, error: 'Could not update the link. Refresh and try again.' }; }
}
export async function addBehavioralQuestion(input: { title: string; focus: string[]; company: string; kind: string }) {
  await requireAppAccess();
  if (!input || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 500 || typeof input.company !== 'string' || input.company.length > 120 || !validFocus(input.focus) || !input.focus.length || !['experience', 'introduction', 'motivation'].includes(input.kind)) return { ok: false as const, error: 'Enter a question, category, and at least one focus area.' };
  const id = crypto.randomUUID();
  await db.insert(behavioralQuestions).values({ id, title: input.title.trim(), focus: input.focus, company: input.company.trim(), kind: input.kind }); revalidatePath('/behavioral');
  return { ok: true as const, id };
}
export async function prepareBehavioralStory(id: string | null): Promise<{ ok: true; snapshot: StorySnapshot | null } | { ok: false; error: string }> {
  await requireAppAccess();
  if (!id) return { ok: true, snapshot: null };
  const item = await getBehavioralStory(id);
  if (!item) return { ok: false, error: 'The selected story is unavailable. Select another story.' };
  const { note } = item;
  return { ok: true, snapshot: { id: note.id, title: note.title, tags: note.tags, blocks: note.blocks, version: note.version ?? null } };
}
export async function saveBehavioralReview(id: string, review: SelfReview) {
  await requireAppAccess();
  if (!validReview(review)) return { ok: false as const, error: 'Invalid self-review. Keep each answer under 10,000 characters.' };
  if (!await setBehavioralReview(id, review)) return { ok: false as const, error: 'Attempt not found.' };
  revalidatePath('/behavioral'); return { ok: true as const };
}
export async function removeBehavioralAttempt(id: string) {
  await requireAppAccess();
  const item = await getBehavioralAttempt(id);
  if (!item) return { ok: false as const, error: 'Attempt not found.' };
  await db.delete(behavioralAttempts).where(eq(behavioralAttempts.id, id));
  if (item.fileName) await deleteRecordingFile(item.fileName).catch(() => {});
  revalidatePath('/behavioral'); return { ok: true as const };
}

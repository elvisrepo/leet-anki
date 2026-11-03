import { createHash } from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from './db/client';
import { problems, progress, recallCards } from './db/schema';
import { browserSelectionSaveSchema } from './browser-selection';
import { plainToMarkdown } from './recall-presentation';
import { newRecallSchedule } from './recall-scheduler';

export async function browserSelectionProblems() { return db.select({ id: problems.id, slug: problems.slug, title: problems.title }).from(problems).orderBy(asc(problems.title)); }
export async function storeBrowserSelection(input: unknown) {
  const parsed = browserSelectionSaveSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || 'Check the selection and card fields.');
  const value = parsed.data, wantsNote = value.mode !== 'card', wantsCard = value.mode !== 'note';
  const fingerprint = `browser-selection:${value.id}:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;
  return db.transaction(async tx => {
    // One request may be retried, and different browser captures may append concurrently.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`browser-selection:${value.id}`},0))`);
    if (value.problemId) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`browser-notes:${value.problemId}`},0))`);
    const [problem] = value.problemId ? await tx.select({ id: problems.id, title: problems.title, slug: problems.slug }).from(problems).where(eq(problems.id, value.problemId)) : [];
    if (value.problemId && !problem) throw new Error('The selected problem is unavailable. Choose another problem.');
    const [existing] = await tx.select().from(recallCards).where(eq(recallCards.id, value.id));
    if (existing && existing.importKey !== fingerprint) throw new Error('This request was already saved with different content. Close this dialog and capture again.');
    const escape = (text: string) => text.replace(/[\[\]\\]/g, '\\$&');
    const problemHref = problem ? `/problems/${encodeURIComponent(problem.slug)}` : null;
    const references = `\n\n---\n${problem ? `Problem: [${escape(problem.title)}](<${problemHref}>)\n\n` : ''}Source: [${escape(value.source.title)}](<${value.source.url}>)`;
    const answer = (value.format === 'markdown' ? value.answer : plainToMarkdown(value.answer)) + references;
    if (wantsCard && answer.length > 16000) throw new Error('Shorten the answer to leave room for its source links (16,000 characters total).');
    let appended: string | null = null;
    if (wantsNote && problem) {
      await tx.insert(progress).values({ problemId: problem.id }).onConflictDoNothing();
      const [saved] = await tx.select({ notes: progress.notes, format: progress.notesFormat }).from(progress).where(eq(progress.problemId, problem.id)).for('update');
      const section = `${value.format === 'markdown' ? value.note : plainToMarkdown(value.note)}\n\nSource: ${value.source.title}\n${value.source.url}`;
      appended = section;
      // Repeated identical excerpts are kept once; no hidden receipt text is added to the note.
      const current=saved.format === 'markdown' ? saved.notes || '' : plainToMarkdown(saved.notes || '');
      if (!current.includes(section)) {
        const notes = `${current.trimEnd()}${current.trim() ? '\n\n---\n\n' : ''}${section}`;
        if (notes.length > 1_000_000) throw new Error('The problem notes are full. Shorten them before appending this selection.');
        await tx.update(progress).set({ notes, notesFormat: 'markdown', updatedAt: new Date() }).where(eq(progress.problemId, problem.id));
      }
    }
    if (wantsCard && !existing) {
      const now = new Date(), schedule = newRecallSchedule(now);
      await tx.insert(recallCards).values({ id: value.id, question: value.question, answer, deck: value.deck, tags: value.tags,
        presentation: { format: 'markdown', cloze: null }, sourceTitle: `${problem ? `${problem.title} · ` : ''}${value.source.title}`.slice(0,1000), sourceUrl: value.source.url, importKey: fingerprint, schedule, dueAt: now });
    }
    return { problemId: problem?.id ?? null, problemHref, appended, format: 'markdown' as const, cardId: wantsCard ? value.id : null };
  });
}

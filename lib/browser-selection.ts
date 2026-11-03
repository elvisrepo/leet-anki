import { z } from 'zod';
import { recallDeckName, recallTags, recallSourceUrl } from './recall-decks';
export const browserSelectionSourceSchema = z.object({ title: z.string().trim().min(1).max(200), url: recallSourceUrl.transform(value => new URL(value).href), html: z.string().max(1000000).optional(), text: z.string().trim().min(1).max(90000) });
export type BrowserSelectionSource = z.infer<typeof browserSelectionSourceSchema>;
export const browserSelectionSaveSchema = z.object({
  format: z.enum(['plain','markdown']).default('plain'), id: z.uuid(), mode: z.enum(['note', 'card', 'both']), problemId: z.number().int().positive().nullable(), source: browserSelectionSourceSchema,
  note: z.string().trim().max(90000), question: z.string().trim().max(4000), answer: z.string().trim().max(16000), deck: recallDeckName, tags: recallTags,
}).superRefine((input, ctx) => {
  if (input.mode !== 'card' && (!input.problemId || !input.note)) ctx.addIssue({ code: 'custom', message: 'Choose a problem and enter the note to append.' });
  if (input.mode !== 'note' && (!input.question || !input.answer)) ctx.addIssue({ code: 'custom', message: 'Enter a focused recall question and answer.' });
});
export type BrowserSelectionSave = z.infer<typeof browserSelectionSaveSchema>;
export function selectionProblemSlug(pathname: string) { const match = /^\/problems\/([^/]+)(?:\/(?:solve|design))?\/?$/.exec(pathname); try { return match ? decodeURIComponent(match[1]) : null; } catch { return null; } }
export const BROWSER_NOTE_SAVED = 'leetanki:browser-note-saved';

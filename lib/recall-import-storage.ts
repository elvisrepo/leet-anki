import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { recallHtmlMarkdown } from '@/lib/recall-html';
import { clozeNumbers, recallPresentation, validatePresentation, type RecallPresentation } from '@/lib/recall-presentation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/client';
import { journalAssets, recallCards } from '@/lib/db/schema';
import { recallContentSchema } from '@/lib/recall';
import { recallDeckName, recallMetadata, recallSourceUrl, tagsFromText } from '@/lib/recall-decks';
import { newRecallSchedule } from '@/lib/recall-scheduler';
import { MAX_RECALL_TEXT_BYTES, parseRecallText, type RecallTextOptions } from '@/lib/recall-text';
const index = z.number().int().min(-1).max(99);
const optionsSchema = z.object({ delimiter: z.enum(['auto', ',', '\t', ';']), header: z.boolean(), html: z.boolean(), defaultDeck: recallDeckName, duplicates: z.enum(['skip', 'update']), columns: z.object({ question: index.min(0), answer: index.min(0), deck: index, tags: index, id: index, source: index }) });
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export interface RecallImportRow { presentation: RecallPresentation; row: number; question: string; answer: string; deck: string; tags: string[]; sourceUrl: string | null; importKey: string; targetId: string | null; version: number | null; status: 'new' | 'update' | 'skip' | 'invalid'; message: string }
function plain(value: string, html: boolean) { return html ? recallHtmlMarkdown(value) : value.trim(); }
async function plan(text: string, rawOptions: RecallTextOptions) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_RECALL_TEXT_BYTES) throw new Error('Choose a UTF-8 text file smaller than 2 MB.');
  const checked = optionsSchema.safeParse(rawOptions); if (!checked.success) throw new Error('Check the column mappings and default deck (1–120 characters).');
  const options = checked.data, table = parseRecallText(text, options.delimiter, options.header);
  if (!table.rows.length || table.rows.length > 1000) throw new Error('Import between 1 and 1,000 cards at a time.');
  if (new Set(Object.values(options.columns).filter((i) => i >= 0)).size !== Object.values(options.columns).filter((i) => i >= 0).length) throw new Error('Map each column to only one field.');
  const existing = await db.select().from(recallCards), byId = new Map(existing.map((c) => [c.id, c])), byKey = new Map(existing.filter((c) => c.importKey).map((c) => [c.importKey!, c])), byFront = new Map(existing.map((c) => [hash([c.deck, c.question, c.presentation.cloze]), c]));
  const frontCounts = new Map<string, number>(); for (const card of existing) { const key = hash([card.deck, card.question, card.presentation.cloze]); frontCounts.set(key, (frontCounts.get(key) ?? 0) + 1); }
  const seen = new Set<string>();
  const appColumn = table.headers.findIndex((name) => name.toLowerCase() === 'app data');
  const appSchema = z.object({ question: recallContentSchema.shape.question, answer: z.string().max(16000), presentation: recallPresentation, front: z.string(), back: z.string() });
  const expanded = table.rows.flatMap<{ cells: string[]; i: number; cloze: number | null; app: z.infer<typeof appSchema> | null }>((cells, i) => {
    let app: z.infer<typeof appSchema> | null = null;
    if (options.html && appColumn >= 0) {
      try { const parsed = appSchema.safeParse(JSON.parse(cells[appColumn])); if (parsed.success && parsed.data.front === cells[options.columns.question] && parsed.data.back === cells[options.columns.answer]) app = parsed.data; } catch {}
    }
    if (app) return [{ cells, i, cloze: app.presentation.cloze, app }];
    const text = cells[options.columns.question] ?? ''; const numbers = clozeNumbers(plain(text, options.html)); return (numbers.length ? numbers : [null]).map((cloze) => ({ cells, i, cloze, app: null })); });
  if (expanded.length > 1000) throw new Error('This import generates more than 1,000 cards. Split the file.');
  const rows: RecallImportRow[] = expanded.map(({ cells, i, cloze, app }) => {
    const get = (name: keyof typeof options.columns) => options.columns[name] >= 0 ? (cells[options.columns[name]] ?? '').trim() : '';
    const row: RecallImportRow = { presentation: app?.presentation ?? { format: options.html ? 'markdown' : 'plain', cloze }, row: i + 1, question: app?.question ?? plain(get('question'), options.html), answer: app?.answer ?? plain(get('answer'), options.html), deck: get('deck') || options.defaultDeck, tags: tagsFromText(get('tags') + ' ' + table.globalTags), sourceUrl: get('source') || null, importKey: '', targetId: null, version: null, status: 'new', message: '' };
    try {
      if (/\{\{c\d+::/.test(row.answer)) throw new Error('Put cloze text in the Front column; Back is extra explanation.');
      validatePresentation(row.question, row.presentation);
      if (options.html && [...(get('question') + get('answer')).matchAll(/<img\b[^>]*src=["']([^"']+)["']/gi)].some((m) => !/^https?:\/\//i.test(m[1]) && !/^\/api\/assets\/\d+$/.test(m[1]))) throw new Error('This image references an Anki media filename. Upload it here or use an HTTP(S) image URL.');
      if (/\{\{c\d+::/.test(row.question) && !cloze) throw new Error('Invalid cloze syntax. Use {{c1::answer}}.');
      if ((options.html && /<(audio|video)\b/i.test(get('question') + get('answer'))) || /\[sound:/i.test(get('question') + get('answer'))) throw new Error('Audio and video attachments require a media package and are not supported by text import.');
      const content = recallContentSchema.extend({ answer: cloze ? z.string().max(16000) : recallContentSchema.shape.answer }).parse(row), metadata = recallMetadata.parse(row); Object.assign(row, content, metadata);
      if (row.sourceUrl) row.sourceUrl = recallSourceUrl.parse(row.sourceUrl);
      const identity = get('id'); if (identity.length > 200 || /[\r\n\x00-\x1f]/.test(identity)) throw new Error('Invalid external card ID.');
      row.importKey = identity ? 'text:' + identity + (cloze ? `:c${cloze}` : '') : 'text:' + hash([row.deck, row.question, ...(cloze ? [cloze] : [])]);
      if (seen.has(row.importKey)) { row.status = 'skip'; row.message = 'Duplicate within this file.'; return row; } seen.add(row.importKey);
      const localId = identity.match(/^leetanki:([0-9a-f-]{36})$/i)?.[1];
      const local = localId ? byId.get(localId) : undefined;
      const known = (local && (local.presentation.cloze === cloze || identity.startsWith('leetanki:')) ? local : undefined) ?? byKey.get(row.importKey);
      if (!known && (frontCounts.get(hash([row.deck, row.question, row.presentation.cloze])) ?? 0) > 1) throw new Error('Several cards have this front in this deck. Map an ID to choose the correct card.');
      const current = known ?? byFront.get(hash([row.deck, row.question, row.presentation.cloze]));
      if (current) { row.targetId = current.id; row.version = current.version; row.status = options.duplicates === 'update' ? 'update' : 'skip'; row.message = row.status === 'update' ? 'Update content; keep scheduling and source links.' : 'Already exists.'; }
    } catch (error) { row.status = 'invalid'; row.message = error instanceof z.ZodError ? 'Invalid or oversized question, answer, deck, tags, or source URL.' : error instanceof Error ? error.message : 'Invalid row.'; }
    return row;
  });
  const targets = new Set<string>();
  for (const row of rows) if (row.targetId && row.status === 'update') { if (targets.has(row.targetId)) { row.status = 'skip'; row.message = 'Another row already updates this card.'; } targets.add(row.targetId); }
  return { rows, fingerprint: hash(rows) };
}
export async function previewRecallImport(text: string, options: RecallTextOptions) {
  try { return { ok: true as const, ...await plan(text, options) }; }
  catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : 'Could not preview import.' }; }
}
export async function importRecallText(text: string, options: RecallTextOptions, fingerprint: string, media?: Map<string, { mimeType: string; bytes: Buffer }>) {
  try {
    const preview = await plan(text, options);
    if (preview.fingerprint !== fingerprint) throw new Error('Cards changed since the preview. Preview again before importing.');
    const result = await db.transaction(async (tx) => {
      let added = 0, updated = 0;
      const replacements = new Map<string, string>();
      if (media) for (const [url, file] of media) {
        if (!preview.rows.some((row) => ['new', 'update'].includes(row.status) && (row.question.includes(url) || row.answer.includes(url)))) continue;
        const [asset] = await tx.insert(journalAssets).values(file).returning({ id: journalAssets.id });
        replacements.set(url, `/api/assets/${asset.id}`);
      }
      const replace = (text: string) => { for (const [url, local] of replacements) text = text.replaceAll(url, local); return text; };
      for (const row of preview.rows) {
        if (row.status === 'new') {
          const now = new Date(), schedule = newRecallSchedule(now);
          const inserted = await tx.insert(recallCards).values({ id: crypto.randomUUID(), question: replace(row.question), answer: replace(row.answer), presentation: row.presentation, deck: row.deck, tags: row.tags, sourceUrl: row.sourceUrl, importKey: row.importKey, sourceTitle: 'Imported card', schedule, dueAt: now }).onConflictDoNothing().returning({ id: recallCards.id });
          if (!inserted.length) throw new Error('Another import changed these cards. Preview again.'); added++;
        } else if (row.status === 'update') {
          const updatedRows = await tx.update(recallCards).set({ question: replace(row.question), answer: replace(row.answer), presentation: row.presentation, deck: row.deck, tags: row.tags, version: sql`${recallCards.version} + 1`, updatedAt: new Date() }).where(and(eq(recallCards.id, row.targetId!), eq(recallCards.version, row.version!))).returning({ id: recallCards.id });
          if (!updatedRows.length) throw new Error('A card changed during import. Preview again; nothing was imported.'); updated++;
        }
      }
      return { added, updated, skipped: preview.rows.filter((r) => r.status === 'skip').length, invalid: preview.rows.filter((r) => r.status === 'invalid').length };
    });
    revalidatePath('/review'); return { ok: true as const, ...result };
  } catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : 'Could not import cards. Try again.' }; }
}

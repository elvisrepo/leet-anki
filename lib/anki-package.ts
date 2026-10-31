import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, rm, mkdir, stat, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { z } from 'zod';
import Papa from 'papaparse';
import sanitizeHtml from 'sanitize-html';
import { db } from './db/client';
import { journalAssets } from './db/schema';
import { listRecallCards } from './recall-storage';
import { recallAssetReferences } from './recall-assets';
import { recallMarkdownHtml, recallHtmlMarkdown, recallFormattingTags, recallFormattingAttributes, recallFormattingTransforms } from './recall-html';
import { isolateRecallCloze } from './recall-presentation';
import { escapeRecallHtml, parseRecallText } from './recall-text';
import { previewRecallImport, importRecallText } from './recall-import-storage';
import { rewriteMarkdown } from './markdown-export';
const execute = promisify(execFile);
export const MAX_ANKI_PACKAGE = 50_000_000;
const staging = path.join(tmpdir(), 'leetanki-package-staging');
const extensions: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
async function engine(mode: 'export' | 'import', input: string, output: string) {
  const python = process.env.ANKI_PYTHON || path.join(process.cwd(), '.venv-anki', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  try { await execute(python, [path.join(process.cwd(), 'scripts/anki-package.py'), mode, input, output], { timeout: 90000, maxBuffer: 1_000_000 }); }
  catch (error) {
    const failure = error as { code?: string; stderr?: string };
    if (failure.code === 'ENOENT') throw new Error('Anki package engine is not installed. Run npm run prepare:anki on the server.');
    throw new Error(failure.stderr?.trim().slice(-500) || 'Anki could not process this package. Try exporting the deck again.');
  }
}
export async function exportAnkiPackage(deck: string | undefined, origin: string) {
  const cards = await listRecallCards({ deck }, 2001);
  if (!cards.length) throw new Error('This deck has no cards to export.');
  if (cards.length > 2000) throw new Error('Export up to 2,000 cards per package. Choose a smaller deck.');
  const ids = [...new Set(cards.flatMap((card) => card.presentation.format === 'markdown' ? [...recallAssetReferences(card.question), ...recallAssetReferences(card.answer)].map((ref) => ref.id) : []))];
  const assets = ids.length ? await db.select().from(journalAssets).where(inArray(journalAssets.id, ids)) : [];
  if (assets.length !== ids.length) throw new Error('A card image is missing. Restore the attachment before exporting.');
  if (assets.reduce((sum, file) => sum + file.bytes.length, 0) > MAX_ANKI_PACKAGE) throw new Error('Bundled images exceed 50 MB. Choose a smaller deck.');
  const assetNames = Object.fromEntries(assets.map((file) => [String(file.id), `leetanki-${hash(file.bytes.toString('base64'))}.${extensions[file.mimeType] || 'png'}`]));
  const imageHtml = (html: string) => sanitizeHtml(html, { allowedTags: [...sanitizeHtml.defaults.allowedTags, ...recallFormattingTags, 'img'], allowedAttributes: { ...recallFormattingAttributes, a: ['href', 'title'], img: ['src', 'alt', 'title'] }, transformTags: { ...recallFormattingTransforms, img: (_tag, attrs) => { try { const url = new URL(attrs.src, origin); const id = /^\/api\/assets\/(\d+)$/.exec(url.pathname)?.[1]; if (url.origin === origin && id && assetNames[id]) attrs.src = assetNames[id]; } catch {} return { tagName: 'img', attribs: attrs }; } } });
  const payload = { media: assets.map((file) => ({ name: assetNames[file.id], bytes: file.bytes.toString('base64') })), cards: cards.map((card) => {
    const cloze = card.presentation.cloze;
    const render = (text: string) => imageHtml(card.presentation.format === 'markdown' ? recallMarkdownHtml(text, origin) : `<div>${escapeRecallHtml(text)}</div>`);
    const front = render(cloze ? isolateRecallCloze(card.question, cloze) : card.question), back = render(card.answer);
    return { id: card.id, deck: card.deck, tags: card.tags, cloze: Boolean(cloze), front, back, source: card.sourceHref ? new URL(card.sourceHref, origin).href : '', appData: { question: card.question, answer: card.answer, presentation: card.presentation, id: card.id, front, back, assetNames } };
  }) };
  const directory = await mkdtemp(path.join(tmpdir(), 'leetanki-export-'));
  try { const input = path.join(directory, 'cards.json'), output = path.join(directory, 'deck.apkg'); await writeFile(input, JSON.stringify(payload)); await engine('export', input, output); return await readFile(output); }
  finally { await rm(directory, { recursive: true, force: true }); }
}
interface PackageCard { appIdentity?: { id: string; cloze: number | null } | null; id: string; front: string; back: string; deck: string; tags: string[]; cloze: number | null; source: string; model: string; appData: { question: string; answer: string; presentation: { format: 'plain' | 'markdown'; cloze: number | null }; id: string; assetNames?: Record<string, string> } | null }
interface PackageData { cards: PackageCard[]; media: { name: string; bytes: string }[] }
function packageText(data: PackageData) {
  const media = new Map<string, { mimeType: string; bytes: Buffer }>();
  for (const file of data.media) {
    const extension = file.name.split('.').pop()?.toLowerCase();
    const mimeType = Object.entries(extensions).find(([, ext]) => ext === extension || (ext === 'jpg' && extension === 'jpeg'))?.[0];
    if (!mimeType) continue;
    const bytes = Buffer.from(file.bytes, 'base64'); if (bytes.length > 5_000_000) continue;
    media.set(`https://anki.invalid/media/${hash(file.name)}`, { mimeType, bytes });
  }
  const mediaUrl = (name: string) => { let decoded = name; try { decoded = decodeURIComponent(name); } catch {} const url = `https://anki.invalid/media/${hash(decoded)}`; return media.has(url) ? url : name; };
  const html = (value: string) => sanitizeHtml(value, { allowedTags: [...sanitizeHtml.defaults.allowedTags, ...recallFormattingTags, 'img', 'audio', 'video'], allowedAttributes: { ...recallFormattingAttributes, a: ['href', 'title'], img: ['src', 'alt', 'title'], audio: ['src'], video: ['src'] }, transformTags: { ...recallFormattingTransforms, img: (_tag, attrs) => ({ tagName: 'img', attribs: { ...attrs, src: mediaUrl(attrs.src || '') } }) } });
  const rows = data.cards.map((card) => {
    const identity = z.object({ id: z.uuid(), cloze: z.number().int().min(1).max(99).nullable() }).safeParse(card.appIdentity);
    const localIdentity = identity.success ? identity.data : null;
    const front = html(card.front), back = html(card.back);
    const candidate = z.object({ id: z.uuid(), question: z.string().max(4000), answer: z.string().max(16000), presentation: z.object({ format: z.enum(['plain', 'markdown']), cloze: z.number().int().min(1).max(99).nullable() }), assetNames: z.record(z.string(), z.string()).optional() }).safeParse(card.appData);
    const app = candidate.success ? candidate.data : null;
    const remap = (text: string) => rewriteMarkdown(text, (url) => { const id = /^\/api\/assets\/(\d+)$/.exec(url)?.[1]; return id && app?.assetNames?.[id] ? mediaUrl(app.assetNames[id]) : url; });
    // This metadata is validated again by the shared import planner. No JS/CSS
    // templates from an Anki package are executed in our app.
    const original = app ? { question: app.presentation.format === 'markdown' ? remap(app.question) : app.question, answer: app.presentation.format === 'markdown' ? remap(app.answer) : app.answer, presentation: app.presentation, front, back } : card.cloze ? { question: recallHtmlMarkdown(localIdentity?.cloze ? front.replaceAll('{{c1::', `{{c${localIdentity.cloze}::`) : front), answer: recallHtmlMarkdown(back), presentation: { format: 'markdown', cloze: localIdentity?.cloze ?? card.cloze }, front, back } : null;
    return [front, back, card.deck, card.tags.join(' '), app ? `leetanki:${app.id}` : localIdentity ? `leetanki:${localIdentity.id}` : card.id, card.source, original ? JSON.stringify(original) : ''];
  });
  const text = '#separator:Tab\n#html:true\n#columns:Front\tBack\tDeck\tTags\tID\tSource\tApp data\n' + Papa.unparse(rows, { delimiter: '\t', quotes: true });
  const table = parseRecallText(text);
  return { text, media, options: { delimiter: 'auto' as const, header: false, html: true, defaultDeck: 'General', duplicates: 'skip' as 'skip' | 'update', columns: table.columns } };
}
async function readStage(token: string) {
  z.uuid().parse(token); const directory = path.join(staging, token), info = await stat(directory);
  if (Date.now() - info.mtimeMs > 3600000) { await rm(directory, { recursive: true, force: true }); throw new Error('Package preview expired. Upload it again.'); }
  return { directory, data: JSON.parse(await readFile(path.join(directory, 'parsed.json'), 'utf8')) as PackageData };
}
export async function previewAnkiPackage(file: File, duplicates: 'skip' | 'update') {
  if (!file.name.toLowerCase().endsWith('.apkg') || file.size > MAX_ANKI_PACKAGE) throw new Error('Choose an .apkg deck file up to 50 MB.');
  await mkdir(staging, { recursive: true, mode: 0o700 });
  for (const name of await readdir(staging)) { if (!z.uuid().safeParse(name).success) continue; const dir = path.join(staging, name); try { if (Date.now() - (await stat(dir)).mtimeMs > 3600000) await rm(dir, { recursive: true, force: true }); } catch {} }
  const token = randomUUID(); const directory = path.join(staging, token); await mkdir(directory, { mode: 0o700 });
  try {
    const input = path.join(directory, 'deck.apkg'), output = path.join(directory, 'parsed.json');
    await writeFile(input, Buffer.from(await file.arrayBuffer())); await engine('import', input, output); await rm(input);
    const data = JSON.parse(await readFile(output, 'utf8')) as PackageData;
    const plan = packageText(data); plan.options.duplicates = duplicates;
    const result = await previewRecallImport(plan.text, plan.options); if (!result.ok) throw new Error(result.error);
    return { ...result, token, models: [...new Set(data.cards.map((card) => card.model))] };
  } catch (error) { await rm(directory, { recursive: true, force: true }); throw error; }
}
export async function commitAnkiPackage(token: string, fingerprint: string, duplicates: 'skip' | 'update') {
  const { data } = await readStage(token), plan = packageText(data); plan.options.duplicates = duplicates;
  return importRecallText(plan.text, plan.options, fingerprint, plan.media);
}

/**
 * Journal model (rich entries made of blocks) — pure types + helpers.
 * No I/O, safe to unit test.
 */

import type { DateStr } from './dates';

export interface JournalBlockMetadata {
  /** Optional user label, independent of the block's content. */
  title?: string;
}

export interface TextBlock extends JournalBlockMetadata {
  id: string;
  type: 'text';
  text: string;
}

export interface BoardBlock extends JournalBlockMetadata {
  id: string;
  type: 'board';
  scene: unknown;
}

export interface ImageBlock extends JournalBlockMetadata {
  id: string;
  type: 'image';
  assetId: number;
}

export interface EmbedBlock extends JournalBlockMetadata {
  id: string;
  type: 'embed';
  url: string;
}

export interface CodeBlock extends JournalBlockMetadata {
  id: string;
  type: 'code';
  language: string;
  code: string;
}

export interface ProblemBlock extends JournalBlockMetadata {
  id: string;
  type: 'problem';
  problemId: number;
}

export type JournalBlock = TextBlock | BoardBlock | ImageBlock | EmbedBlock | CodeBlock | ProblemBlock;

export const MAX_BLOCKS = 200;
export const MAX_BLOCK_TITLE_CHARS = 120;
export const MAX_IMAGE_BYTES = 5_000_000;
export const MAX_ENTRY_BYTES = 10_000_000;
export const MAX_TEXT_CHARS = 200_000;
export const MAX_BOARD_BYTES = 4_000_000;
export const MAX_CODE_CHARS = 50_000;
export const MAX_LANGUAGE_CHARS = 24;

export const CODE_LANGUAGES = [
  'plaintext',
  'javascript',
  'typescript',
  'jsx',
  'tsx',
  'python',
  'java',
  'cpp',
  'c',
  'csharp',
  'go',
  'rust',
  'ruby',
  'php',
  'kotlin',
  'swift',
  'sql',
  'bash',
  'json',
  'yaml',
  'html',
  'css',
] as const;

export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];

function newId(): string {
  return crypto.randomUUID();
}

export function newTextBlock(text = ''): TextBlock {
  return { id: newId(), type: 'text', text };
}

export function newBoardBlock(): BoardBlock {
  return { id: newId(), type: 'board', scene: null };
}

export function newImageBlock(assetId: number): ImageBlock {
  return { id: newId(), type: 'image', assetId };
}

export function newEmbedBlock(url: string): EmbedBlock {
  return { id: newId(), type: 'embed', url };
}

export function newCodeBlock(language = 'plaintext', code = ''): CodeBlock {
  return { id: newId(), type: 'code', language, code };
}

export function newProblemBlock(problemId: number): ProblemBlock {
  return { id: newId(), type: 'problem', problemId };
}

export interface EmbedInfo {
  kind: 'youtube' | 'vimeo';
  embedUrl: string;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID = /^\d{5,12}$/;

export function parseEmbed(rawUrl: string): EmbedInfo | null {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');

  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return id && YOUTUBE_ID.test(id)
      ? { kind: 'youtube', embedUrl: `https://www.youtube.com/embed/${id}` }
      : null;
  }
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    const v = url.searchParams.get('v');
    if (v && YOUTUBE_ID.test(v)) {
      return { kind: 'youtube', embedUrl: `https://www.youtube.com/embed/${v}` };
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if ((parts[0] === 'shorts' || parts[0] === 'embed') && parts[1] && YOUTUBE_ID.test(parts[1])) {
      return { kind: 'youtube', embedUrl: `https://www.youtube.com/embed/${parts[1]}` };
    }
    return null;
  }
  if (host === 'vimeo.com') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && VIMEO_ID.test(id)
      ? { kind: 'vimeo', embedUrl: `https://player.vimeo.com/video/${id}` }
      : null;
  }
  return null;
}

export type BlocksValidation = { ok: true; blocks: JournalBlock[] } | { ok: false; error: string };

/** Keep the displayed size aligned with the existing save limit, measured in JSON code units. */
export function serializedBlocksSize(blocks: readonly unknown[]): number {
  return JSON.stringify(blocks).length;
}

export function validateBlocks(input: unknown): BlocksValidation {
  if (!Array.isArray(input)) return { ok: false, error: 'Blocks must be an array' };
  if (input.length > MAX_BLOCKS) return { ok: false, error: `Too many blocks (max ${MAX_BLOCKS})` };
  if (serializedBlocksSize(input) > MAX_ENTRY_BYTES) {
    return { ok: false, error: `The combined blocks exceed the ${MAX_ENTRY_BYTES / 1_000_000} MB save limit. Drawings and their embedded images count toward this limit.` };
  }

  const blocks: JournalBlock[] = [];
  for (const [i, raw] of input.entries()) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return { ok: false, error: `blocks[${i}] must be an object` };
    }
    const block = raw as Record<string, unknown>;
    if (typeof block.id !== 'string' || block.id.length === 0 || block.id.length > 64) {
      return { ok: false, error: `blocks[${i}].id must be a short string` };
    }
    if (block.title !== undefined && (typeof block.title !== 'string' || block.title.length > MAX_BLOCK_TITLE_CHARS)) {
      return { ok: false, error: `blocks[${i}].title must be a string up to ${MAX_BLOCK_TITLE_CHARS} characters` };
    }
    const metadata = typeof block.title === 'string' && block.title.trim() ? { title: block.title.trim() } : {};
    switch (block.type) {
      case 'text': {
        if (typeof block.text !== 'string') {
          return { ok: false, error: `blocks[${i}].text must be a string` };
        }
        if (block.text.length > MAX_TEXT_CHARS) {
          return { ok: false, error: `blocks[${i}].text is too long` };
        }
        blocks.push({ ...metadata, id: block.id, type: 'text', text: block.text });
        break;
      }
      case 'board': {
        if (
          block.scene !== null &&
          (typeof block.scene !== 'object' || Array.isArray(block.scene))
        ) {
          return { ok: false, error: `blocks[${i}].scene must be an object` };
        }
        if (block.scene !== null && JSON.stringify(block.scene).length > MAX_BOARD_BYTES) {
          return { ok: false, error: `blocks[${i}].scene exceeds the 4MB board limit` };
        }
        blocks.push({ ...metadata, id: block.id, type: 'board', scene: block.scene });
        break;
      }
      case 'image': {
        if (!Number.isInteger(block.assetId) || (block.assetId as number) <= 0) {
          return { ok: false, error: `blocks[${i}].assetId must be a positive integer` };
        }
        blocks.push({ ...metadata, id: block.id, type: 'image', assetId: block.assetId as number });
        break;
      }
      case 'embed': {
        if (typeof block.url !== 'string' || block.url.length > 2048) {
          return { ok: false, error: `blocks[${i}].url must be a string` };
        }
        blocks.push({ ...metadata, id: block.id, type: 'embed', url: block.url });
        break;
      }
      case 'code': {
        if (typeof block.language !== 'string' || block.language.length > MAX_LANGUAGE_CHARS) {
          return { ok: false, error: `blocks[${i}].language must be a short string` };
        }
        if (typeof block.code !== 'string') {
          return { ok: false, error: `blocks[${i}].code must be a string` };
        }
        if (block.code.length > MAX_CODE_CHARS) {
          return { ok: false, error: `blocks[${i}].code is too long` };
        }
        blocks.push({ ...metadata, id: block.id, type: 'code', language: block.language, code: block.code });
        break;
      }
      case 'problem': {
        if (!Number.isInteger(block.problemId) || (block.problemId as number) <= 0) {
          return { ok: false, error: `blocks[${i}].problemId must be a positive integer` };
        }
        blocks.push({ ...metadata, id: block.id, type: 'problem', problemId: block.problemId as number });
        break;
      }
      default:
        return { ok: false, error: `blocks[${i}].type is unknown` };
    }
  }
  return { ok: true, blocks };
}

const OUTCOME_LABELS: Record<string, string> = {
  independent: 'solved',
  hints: 'with hints',
  solution: 'saw solution',
  fail: 'failed',
};

export function composeActivityDraft(input: {
  attempts: { title: string; outcome: string }[];
  totalMinutes: number;
  successStreak: number;
}): string {
  if (input.attempts.length === 0) return '';
  const shown = input.attempts
    .slice(0, 6)
    .map((a) => `${a.title} (${OUTCOME_LABELS[a.outcome] ?? a.outcome})`);
  const extra = input.attempts.length - shown.length;
  const list = extra > 0 ? `${shown.join(', ')} and ${extra} more` : shown.join(', ');
  const time = input.totalMinutes > 0 ? ` · ${input.totalMinutes} min logged` : '';
  const streak = input.successStreak > 1 ? ` · streak ${input.successStreak}` : '';
  const noun = input.attempts.length === 1 ? 'problem' : 'problems';
  return `${input.attempts.length} ${noun}: ${list}${time}${streak}.`;
}

export function entryPreview(blocks: JournalBlock[], maxChars = 120): string {
  for (const block of blocks) {
    if (block.type === 'text' && block.text.trim()) {
      const flat = block.text.trim().replace(/\s+/g, ' ');
      return flat.length > maxChars ? `${flat.slice(0, maxChars - 1)}…` : flat;
    }
  }
  const first = blocks[0];
  if (first?.title?.trim()) return first.title.trim();
  if (!first) return '';
  if (first.type === 'board') return 'Drawing';
  if (first.type === 'image') return 'Image';
  if (first.type === 'embed') return 'Embedded video';
  if (first.type === 'code') return 'Code snippet';
  if (first.type === 'problem') return 'Linked problem';
  return '';
}

export interface JournalCalendarDay {
  date: DateStr;
  dayOfMonth: number;
  isToday: boolean;
  isFuture: boolean;
  entryCount: number;
}

export interface JournalCalendarMonth {
  monthKey: string;
  label: string;
  days: JournalCalendarDay[];
  leadingBlanks: number;
}

export function monthKeyOf(date: DateStr): string {
  return date.slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Monday-first month grid with per-day entry counts (journal browsing, /journal page). */
export function computeJournalMonth(
  monthKey: string,
  today: DateStr,
  entryDates: DateStr[],
): JournalCalendarMonth {
  const [year, month] = monthKey.split('-').map(Number);
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leadingBlanks = (dow + 6) % 7;

  const counts = new Map<DateStr, number>();
  for (const date of entryDates) {
    if (date.startsWith(monthKey)) counts.set(date, (counts.get(date) ?? 0) + 1);
  }

  const days: JournalCalendarDay[] = [];
  for (let day = 1; day <= dayCount; day += 1) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    days.push({
      date,
      dayOfMonth: day,
      isToday: date === today,
      isFuture: date > today,
      entryCount: counts.get(date) ?? 0,
    });
  }

  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return { monthKey, label, days, leadingBlanks };
}

import { fromMarkdown } from 'mdast-util-from-markdown';
import { entryPreview, type JournalBlock } from './journal';
import type { JournalEntryListItem } from './queries';
export interface JournalFilters { scope: 'all' | 'today' | 'pinned'; tag: string; query: string; day: string; month: string }
export const defaultJournalFilters: JournalFilters = { scope: 'all', tag: '', query: '', day: '', month: '' };
export function journalFilters(value: unknown): JournalFilters {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return { scope: input.scope === 'today' || input.scope === 'pinned' ? input.scope : 'all',
    tag: typeof input.tag === 'string' ? input.tag.slice(0, 50) : '', query: typeof input.query === 'string' ? input.query.slice(0, 2000) : '',
    day: typeof input.day === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(input.day) ? input.day : '',
    month: typeof input.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(input.month) ? input.month : '' };
}
export function filterJournalEntries(entries: JournalEntryListItem[], filters: JournalFilters, today: string, matches: Set<string>): JournalEntryListItem[] {
  return entries.filter((entry) => (filters.scope !== 'today' || entry.entryDate === today)
    && (filters.scope !== 'pinned' || entry.pinned)
    && (!filters.day || entry.entryDate === filters.day)
    && (!filters.tag || entry.tags.includes(filters.tag))
    && (!filters.query.trim() || matches.has(`journal:${entry.id}`)))
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.id - a.id);
}
export function journalDayLabel(date: string, today: string) {
  if (date === today) return 'Today';
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (yesterday.toISOString().slice(0, 10) === date) return 'Yesterday';
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

/** Preview rendered text rather than Markdown markers and link destinations. */
export function journalPreviewText(markdown: string): string {
  const text = (node: { type: string; value?: string; alt?: string; children?: unknown[] }): string => {
    if (node.type === 'html') return '';
    if (node.value !== undefined) return node.value;
    if (node.alt !== undefined) return node.alt;
    const separator = ['paragraph', 'heading', 'link', 'emphasis', 'strong', 'delete'].includes(node.type) ? '' : ' ';
    return (node.children ?? []).map((child) => text(child as Parameters<typeof text>[0])).join(separator);
  };
  const value = text(fromMarkdown(markdown)).replace(/\s+/g, ' ').trim();
  return value.length > 120 ? `${value.slice(0, 119)}…` : value;
}
export function journalEntryPreview(blocks: JournalBlock[]): string {
  const first = blocks.find((block) => block.type === 'text' && block.text.trim());
  return first?.type === 'text' ? journalPreviewText(first.text) : entryPreview(blocks);
}

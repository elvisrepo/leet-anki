import { describe, expect, it } from 'vitest';
import { defaultJournalFilters, filterJournalEntries, journalDayLabel, journalFilters, journalPreviewText } from '../lib/journal-workspace';
import type { JournalEntryListItem } from '../lib/queries';
const entry = (id: number, date: string, tags: string[] = [], pinned = false): JournalEntryListItem => ({ id, entryDate: date, tags, pinned, title: null, preview: '', blockCount: 0, updatedAt: '' });
const entries = [entry(1, '2026-10-23', ['hash-map']), entry(3, '2026-10-24', ['reflection'], true), entry(2, '2026-10-24', ['hash-map'], true)];
describe('journal organization', () => {
  it('combines scope, day, tags and indexed content matches, in chronological order', () => {
    expect(filterJournalEntries(entries, defaultJournalFilters, '2026-10-24', new Set()).map((row) => row.id)).toEqual([3, 2, 1]);
    expect(filterJournalEntries(entries, { ...defaultJournalFilters, scope: 'pinned', tag: 'hash-map' }, '2026-10-24', new Set()).map((row) => row.id)).toEqual([2]);
    expect(filterJournalEntries(entries, { ...defaultJournalFilters, scope: 'today' }, '2026-10-24', new Set()).map((row) => row.id)).toEqual([3, 2]);
    expect(filterJournalEntries(entries, { ...defaultJournalFilters, day: '2026-10-23' }, '2026-10-24', new Set()).map((row) => row.id)).toEqual([1]);
    expect(filterJournalEntries(entries, { ...defaultJournalFilters, query: 'body' }, '2026-10-24', new Set(['journal:2', 'note:1'])).map((row) => row.id)).toEqual([2]);
  });
  it('handles old or corrupted session preferences', () => {
    expect(journalFilters(null)).toEqual(defaultJournalFilters);
    expect(journalFilters({ scope: 'unknown', month: '2026-99', day: 'broken', query: 12 })).toEqual(defaultJournalFilters);
  });
  it('shows readable preview text without Markdown markers or link URLs', () => {
    expect(journalPreviewText('# Hash maps\n\nUse **keys** and [Two Sum](/problems/two-sum).')).toBe('Hash maps Use keys and Two Sum.');
  });
  it('labels dates independently of browser timezone', () => {
    expect(journalDayLabel('2026-10-24', '2026-10-24')).toBe('Today');
    expect(journalDayLabel('2026-10-23', '2026-10-24')).toBe('Yesterday');
    expect(journalDayLabel('2026-10-01', '2026-10-24')).toBe('Oct 1, 2026');
  });
});

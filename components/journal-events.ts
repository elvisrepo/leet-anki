'use client';
import type { JournalEntryListItem } from '@/lib/queries';
export interface JournalChange { id: number; patch?: Partial<JournalEntryListItem>; removed?: boolean }
export function notifyJournalChanged(change: JournalChange) { window.dispatchEvent(new CustomEvent('journal-entry-changed', { detail: change })); }

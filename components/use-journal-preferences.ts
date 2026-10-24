'use client';
import { useSyncExternalStore } from 'react';
import { journalFilters, type JournalFilters } from '@/lib/journal-workspace';
const key = 'journal-workspace';
let fallback: string | null = null;
function subscribe(callback: () => void) {
  window.addEventListener('journal-preferences', callback);
  window.addEventListener('storage', callback);
  return () => { window.removeEventListener('journal-preferences', callback); window.removeEventListener('storage', callback); };
}
function read() { try { return sessionStorage.getItem(key) ?? fallback; } catch { return fallback; } }
function parse(value: string | null) { try { return JSON.parse(value ?? '{}') as Record<string, unknown>; } catch { return {}; } }
export function useJournalPreferences() {
  const stored = useSyncExternalStore(subscribe, read, () => null);
  const value = parse(stored);
  return { filters: journalFilters(value), selectedId: Number.isSafeInteger(value.selectedId) ? value.selectedId as number : null,
    update: (patch: Partial<JournalFilters> & { selectedId?: number }) => {
      fallback = JSON.stringify({ ...parse(read()), ...patch });
      try { sessionStorage.setItem(key, fallback); } catch { /* In-memory preferences still work. */ }
      window.dispatchEvent(new Event('journal-preferences'));
    },
  };
}

'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

type PageWidth = 'full' | 'centered';

const STORAGE_PREFIX = 'leetanki:page-width:';
const CHANGE_EVENT = 'leetanki:page-width-change';
const temporaryWidths = new Map<string, PageWidth>();
const centeredSections = new Set(['board', 'focus', 'notes', 'journal', 'cards', 'settings', 'docs']);

function subscribe(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function getDefaultWidth(pathname: string): PageWidth {
  const [, section, page] = pathname.split('/');
  return centeredSections.has(section)
    || pathname === '/study'
    || pathname === '/study/trash'
    || (section === 'behavioral' && (page === 'stories' || page === 'attempts'))
    ? 'centered' : 'full';
}

function usePageWidth(pathname: string) {
  const page = pathname.replace(/\/+$/, '') || '/';
  const key = STORAGE_PREFIX + page;
  const override = useSyncExternalStore(subscribe, () => {
    const temporary = temporaryWidths.get(key);
    if (temporary) return temporary;
    try {
      const saved = localStorage.getItem(key);
      return saved === 'full' || saved === 'centered' ? saved : null;
    } catch {
      return null;
    }
  }, () => null);
  const save = (width: PageWidth) => {
    try {
      localStorage.setItem(key, width);
      temporaryWidths.delete(key);
    } catch {
      temporaryWidths.set(key, width);
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  return { override, width: override ?? getDefaultWidth(page), save };
}

export function AppMain({ children }: { children: ReactNode }) {
  const { override } = usePageWidth(usePathname());
  return (
    <main data-app-main data-page-width={override ?? undefined} className="w-full flex-1 px-[var(--app-page-gutter)] pt-6 pb-24 md:py-8">
      {children}
    </main>
  );
}

export function PageWidthControl({ pathname }: { pathname: string }) {
  const { width, save } = usePageWidth(pathname);
  return (
    <label className="relative ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-white/5 hover:text-white focus-within:ring-2 focus-within:ring-accent md:ml-0 2xl:w-auto 2xl:justify-start 2xl:gap-2 2xl:px-2" title="Page width">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 5v14m18-14v14M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3" />
      </svg>
      <span className="hidden 2xl:inline">Width</span>
      <select aria-label="Page width" value={width} onChange={(event) => save(event.currentTarget.value === 'centered' ? 'centered' : 'full')} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
        <option value="full">Full width</option>
        <option value="centered">Centered</option>
      </select>
    </label>
  );
}

'use client';

import { useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LIST_COOKIE, type ProblemListFilter } from '@/lib/problem-lists';

export interface ListOption {
  slug: ProblemListFilter;
  name: string;
  solved: number;
  total: number;
}

export function ProblemListSelector({ value, options }: { value: ProblemListFilter; options: ListOption[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    // URL selections (including browser back/forward) become the remembered default.
    if (value !== 'all') {
      document.cookie = `${LIST_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
    }
  }, [value]);

  return (
    <label className="flex w-full flex-col gap-1.5 text-xs text-muted">
      Problem list
      <select
        aria-label="Problem list"
        value={value}
        disabled={pending}
        onChange={(event) => {
          const url = new URL(window.location.href);
          url.searchParams.set('list', event.target.value);
          url.searchParams.delete('topic');
          startTransition(() => router.push(`${url.pathname}${url.search}`, { scroll: false }));
        }}
        className="w-full rounded-lg border border-panel-border bg-panel px-3 py-2 text-sm text-slate-200 outline-none focus:border-accent disabled:opacity-60"
      >
        {options.map((option) => (
          <option key={option.slug} value={option.slug}>
            {option.name} · {option.solved}/{option.total} solved
          </option>
        ))}
      </select>
      <span aria-live="polite">{pending ? 'Loading list…' : 'Progress is shared across lists.'}</span>
    </label>
  );
}

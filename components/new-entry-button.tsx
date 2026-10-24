'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createEntry } from '@/app/actions';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';

export function NewEntryButton({ today, compact = false }: { today: string; compact?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const create = (draftFromActivity: boolean) => {
    setError(null);
    startTransition(async () => {
      const res = await createEntry({ entryDate: today, draftFromActivity });
      if (res.ok) {
        router.push(`/journal/${res.id}`);
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <div className={cn('flex flex-col gap-1', compact ? 'items-start' : 'items-end')}>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => create(true)}>
          {pending ? 'Creating…' : compact ? 'With activity' : "New entry + today's activity"}
        </Button>
        <Button size="sm" disabled={pending} onClick={() => create(false)}>
          New entry
        </Button>
      </div>
      {error && <span className="text-xs text-rose-400">{error}</span>}
    </div>
  );
}

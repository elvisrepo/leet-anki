'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createEntry } from '@/app/actions';
import { Button } from '@/components/ui';

export function NewEntryButton({ today }: { today: string }) {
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
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => create(true)}>
          {pending ? 'Creating…' : "New entry + today's activity"}
        </Button>
        <Button size="sm" disabled={pending} onClick={() => create(false)}>
          New entry
        </Button>
      </div>
      {error && <span className="text-xs text-rose-400">{error}</span>}
    </div>
  );
}

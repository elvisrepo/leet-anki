'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { quickWriteEntry } from '@/app/actions';
import { Button, Card, CardTitle } from '@/components/ui';

export function JournalQuickWrite({ todayEntryId }: { todayEntryId: number | null }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: number; created: boolean } | null>(null);
  const [entryId, setEntryId] = useState<number | null>(todayEntryId);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const save = () => {
    const value = text.trim();
    if (!value || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await quickWriteEntry({ text: value });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setText('');
      setEntryId(res.id);
      setSaved({ id: res.id, created: res.created });
      router.refresh();
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (!(event.metaKey || event.ctrlKey) || event.key !== 'Enter') return;
      event.preventDefault();
      if (!text.trim()) {
        textareaRef.current?.focus();
        return;
      }
      save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <CardTitle className="mb-0">Journal</CardTitle>
        {entryId ? (
          <Link href={`/journal/${entryId}`} className="text-xs text-accent hover:underline">
            Today&apos;s entry &rarr;
          </Link>
        ) : (
          <Link href="/journal" className="text-xs text-muted transition-colors hover:text-slate-200">
            All entries &rarr;
          </Link>
        )}
      </div>
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          if (saved) setSaved(null);
        }}
        rows={4}
        maxLength={4000}
        placeholder="What clicked today? One honest sentence beats a perfect summary."
        className="w-full resize-y rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
      />
      <div className="mt-3 flex items-center justify-between gap-2">
        <Button type="button" size="sm" onClick={save} disabled={pending || !text.trim()}>
          {pending ? 'Adding…' : "Add to today's entry"}
        </Button>
        <span className="text-[11px] text-muted">⌘/Ctrl + Enter</span>
      </div>
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      {saved && !error && (
        <p className="mt-2 text-xs text-emerald-400">
          {saved.created ? 'Today’s entry created. ' : 'Added to today’s entry. '}
          <Link href={`/journal/${saved.id}`} className="underline">
            Open it
          </Link>
        </p>
      )}
    </Card>
  );
}

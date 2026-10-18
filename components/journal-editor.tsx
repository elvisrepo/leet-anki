'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteEntry, pullActivityDraft, saveEntry, uploadJournalAsset } from '@/app/actions';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDisplay } from '@/lib/dates';
import {
  newBoardBlock,
  newEmbedBlock,
  newImageBlock,
  newTextBlock,
  parseEmbed,
  type JournalBlock,
} from '@/lib/journal';
import type { JournalEntry } from '@/lib/queries';

type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

function AutoTextarea({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={2}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={cn('w-full resize-none outline-none', className)}
    />
  );
}

function BlockControls({
  onMove,
  onRemove,
  canMoveUp,
  canMoveDown,
}: {
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const btn =
    'cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:bg-white/10 hover:text-slate-200 disabled:cursor-default disabled:opacity-30';
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" className={btn} disabled={!canMoveUp} onClick={() => onMove(-1)} title="Move up">
        ↑
      </button>
      <button type="button" className={btn} disabled={!canMoveDown} onClick={() => onMove(1)} title="Move down">
        ↓
      </button>
      <button type="button" className={btn} onClick={onRemove} title="Remove block">
        ✕
      </button>
    </div>
  );
}

export function JournalEditor({ entry }: { entry: JournalEntry }) {
  const router = useRouter();
  const [title, setTitle] = useState(entry.title ?? '');
  const [blocks, setBlocks] = useState<JournalBlock[]>(entry.blocks);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [embedOpen, setEmbedOpen] = useState(false);
  const [embedUrl, setEmbedUrl] = useState('');
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const blocksRef = useRef(blocks);
  const titleRef = useRef(title);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);
  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  const flush = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    setStatus('saving');
    void saveEntry({
      id: entry.id,
      title: titleRef.current.trim() ? titleRef.current : null,
      blocks: blocksRef.current,
    }).then((res) => setStatus(res.ok ? 'saved' : 'error'));
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const touch = () => {
    dirtyRef.current = true;
    setStatus('dirty');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 1500);
  };

  const addBlock = (block: JournalBlock) => {
    setBlocks((prev) => [...prev, block]);
    touch();
  };

  const updateBlock = (id: string, updater: (block: JournalBlock) => JournalBlock) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? updater(b) : b)));
    touch();
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    touch();
  };

  const moveBlock = (id: string, dir: -1 | 1) => {
    setBlocks((prev) => {
      const index = prev.findIndex((b) => b.id === id);
      const target = index + dir;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    touch();
  };

  const uploadFiles = async (files: FileList | File[] | null) => {
    const file = files ? Array.from(files)[0] : undefined;
    if (!file || !file.type.startsWith('image/')) return;
    setNotice(null);
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    const res = await uploadJournalAsset(formData);
    setUploading(false);
    if (res.ok) addBlock(newImageBlock(res.assetId));
    else setNotice(res.error);
  };

  const submitEmbed = () => {
    const url = embedUrl.trim();
    if (!url) return;
    if (!parseEmbed(url)) {
      setEmbedError('Only YouTube and Vimeo links are supported');
      return;
    }
    addBlock(newEmbedBlock(url));
    setEmbedUrl('');
    setEmbedError(null);
    setEmbedOpen(false);
  };

  const insertActivity = async () => {
    setNotice(null);
    const res = await pullActivityDraft(entry.entryDate);
    if (!res.ok) {
      setNotice(res.error);
      return;
    }
    if (!res.draft) {
      setNotice('No attempts logged on this date yet.');
      return;
    }
    addBlock(newTextBlock(res.draft));
  };

  const onDelete = () => {
    if (!window.confirm('Delete this journal entry? This cannot be undone.')) return;
    startDelete(async () => {
      await deleteEntry(entry.id);
      router.push('/journal');
    });
  };

  const addBarClass =
    'cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-slate-500 hover:text-white';

  return (
    <div
      className="space-y-5"
      onPaste={(e) => {
        const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
        if (files.length > 0) {
          e.preventDefault();
          void uploadFiles(files);
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/journal" className="text-xs text-muted hover:text-slate-200">
          ← Journal
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-muted">
            {status === 'idle' && 'Autosaves'}
            {status === 'dirty' && 'Unsaved changes…'}
            {status === 'saving' && 'Saving…'}
            {status === 'saved' && 'Saved ✓'}
            {status === 'error' && <span className="text-rose-400">Save failed — edit to retry</span>}
          </span>
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            className="cursor-pointer rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-300 transition-colors hover:bg-rose-500/10 disabled:opacity-50"
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>

      <div>
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            touch();
          }}
          placeholder="Title (optional)"
          className="w-full bg-transparent text-2xl font-semibold tracking-tight text-white outline-none placeholder:text-slate-500"
        />
        <div className="mt-1 flex items-center gap-3 text-xs text-muted">
          <span>{formatDisplay(entry.entryDate)}</span>
          <button
            type="button"
            onClick={insertActivity}
            className="cursor-pointer text-accent hover:underline"
          >
            Insert this day&apos;s activity
          </button>
          {notice && <span className="text-amber-400">{notice}</span>}
        </div>
      </div>

      <div className="space-y-3">
        {blocks.length === 0 && (
          <p className="rounded-lg border border-dashed border-panel-border px-4 py-6 text-center text-sm text-muted">
            Empty entry — add a text block below, or paste a screenshot anywhere on this page.
          </p>
        )}

        {blocks.map((block, index) => (
          <div key={block.id} className="group">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-medium tracking-wider text-muted uppercase">
                {block.type === 'text' && 'Text'}
                {block.type === 'board' && 'Drawing'}
                {block.type === 'image' && 'Image'}
                {block.type === 'embed' && 'Video'}
              </span>
              <BlockControls
                onMove={(dir) => moveBlock(block.id, dir)}
                onRemove={() => removeBlock(block.id)}
                canMoveUp={index > 0}
                canMoveDown={index < blocks.length - 1}
              />
            </div>

            {block.type === 'text' && (
              <AutoTextarea
                value={block.text}
                onChange={(text) => updateBlock(block.id, (b) => ({ ...b, text }) as JournalBlock)}
                placeholder="Write what you did, what you learned, what to revisit…"
                className="rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm leading-relaxed text-slate-200 placeholder:text-slate-500 focus:border-accent"
              />
            )}

            {block.type === 'board' && (
              <div className="relative h-[420px] overflow-hidden rounded-lg border border-panel-border">
                <ExcalidrawCanvas
                  initialElements={
                    ((block.scene as { elements?: unknown } | null)?.elements ?? []) as unknown[]
                  }
                  onChange={(elements) =>
                    updateBlock(block.id, (b) => ({
                      ...b,
                      scene: { type: 'excalidraw', version: 2, source: 'leetanki', elements },
                    }) as JournalBlock)
                  }
                />
              </div>
            )}

            {block.type === 'image' && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/assets/${block.assetId}`}
                alt=""
                className="max-w-full rounded-lg border border-panel-border"
              />
            )}

            {block.type === 'embed' &&
              (() => {
                const info = parseEmbed(block.url);
                if (!info) {
                  return (
                    <a
                      href={block.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-lg border border-panel-border px-3 py-2 text-sm text-accent hover:underline"
                    >
                      {block.url}
                    </a>
                  );
                }
                return (
                  <div className="aspect-video w-full overflow-hidden rounded-lg border border-panel-border">
                    <iframe
                      src={info.embedUrl}
                      title="Embedded video"
                      className="h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                );
              })()}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-panel-border pt-4">
        <button type="button" className={addBarClass} onClick={() => addBlock(newTextBlock())}>
          + Text
        </button>
        <button type="button" className={addBarClass} onClick={() => addBlock(newBoardBlock())}>
          + Drawing
        </button>
        <button
          type="button"
          className={addBarClass}
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? 'Uploading…' : '+ Image'}
        </button>
        <button type="button" className={addBarClass} onClick={() => setEmbedOpen((v) => !v)}>
          + Video link
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void uploadFiles(e.target.files);
            e.target.value = '';
          }}
        />

        {embedOpen && (
          <div className="flex w-full flex-wrap items-center gap-2">
            <input
              value={embedUrl}
              onChange={(e) => {
                setEmbedUrl(e.target.value);
                setEmbedError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitEmbed();
              }}
              placeholder="https://www.youtube.com/watch?v=… or https://vimeo.com/…"
              className="min-w-0 flex-1 rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
            />
            <Button size="sm" type="button" onClick={submitEmbed}>
              Add
            </Button>
            {embedError && <span className="text-xs text-rose-400">{embedError}</span>}
          </div>
        )}

        {notice && <span className="text-xs text-amber-400">{notice}</span>}
      </div>
    </div>
  );
}

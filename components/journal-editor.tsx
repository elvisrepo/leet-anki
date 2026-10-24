'use client';

import { useEffect, useRef, useState } from 'react';
import { pullActivityDraft, searchProblemsForLink, uploadJournalAsset } from '@/app/actions';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
import { EmbedView, ProblemCardView } from '@/components/journal-blocks';
import { JournalRichText } from '@/components/journal-rich-text';
import { PythonRunPanel } from '@/components/python-run-panel';
import { Button } from '@/components/ui';
import { formatDisplay } from '@/lib/dates';
import {
  CODE_LANGUAGES,
  newBoardBlock,
  newCodeBlock,
  newEmbedBlock,
  newImageBlock,
  newProblemBlock,
  newTextBlock,
  parseEmbed,
  MAX_BLOCK_TITLE_CHARS,
  type JournalBlock,
} from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';

export interface JournalEditorActions {
  setTitle: (title: string) => void;
  addBlock: (block: JournalBlock) => void;
  updateBlock: (id: string, updater: (block: JournalBlock) => JournalBlock) => void;
  removeBlock: (id: string) => void;
  moveBlock: (id: string, dir: -1 | 1) => void;
  discoverCards: (cards: ProblemCard[]) => void;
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

const BLOCK_LABELS: Record<JournalBlock['type'], string> = {
  text: 'Text',
  code: 'Code',
  board: 'Drawing',
  image: 'Image',
  embed: 'Video',
  problem: 'Problem',
};

export function JournalEditor({
  entryDate,
  title,
  blocks,
  cards,
  actions,
  focusBlockId,
  solution = false,
  emptyMessage,
}: {
  entryDate: string;
  title: string;
  blocks: JournalBlock[];
  cards: Record<number, ProblemCard>;
  actions: JournalEditorActions;
  focusBlockId?: string | null;
  solution?: boolean;
  emptyMessage?: string;
}) {
  const [embedOpen, setEmbedOpen] = useState(false);
  const [embedUrl, setEmbedUrl] = useState('');
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problemOpen, setProblemOpen] = useState(false);
  const [problemQuery, setProblemQuery] = useState('');
  const [problemResults, setProblemResults] = useState<ProblemCard[]>([]);
  const [searching, setSearching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!focusBlockId) return;
    const frame = requestAnimationFrame(() => {
      const block = document.querySelector<HTMLElement>(
        `[data-journal-block-id="${CSS.escape(focusBlockId)}"]`,
      );
      block?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusBlockId]);

  const uploadFiles = async (files: FileList | File[] | null) => {
    const file = files ? Array.from(files)[0] : undefined;
    if (!file || !file.type.startsWith('image/')) return;
    setNotice(null);
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    const res = await uploadJournalAsset(formData);
    setUploading(false);
    if (res.ok) actions.addBlock(newImageBlock(res.assetId));
    else setNotice(res.error);
  };

  const submitEmbed = () => {
    const url = embedUrl.trim();
    if (!url) return;
    if (!parseEmbed(url)) {
      setEmbedError('Only YouTube and Vimeo links are supported');
      return;
    }
    actions.addBlock(newEmbedBlock(url));
    setEmbedUrl('');
    setEmbedError(null);
    setEmbedOpen(false);
  };

  const insertActivity = async () => {
    setNotice(null);
    const res = await pullActivityDraft(entryDate);
    if (!res.ok) {
      setNotice(res.error);
      return;
    }
    if (!res.draft) {
      setNotice('No attempts logged on this date yet.');
      return;
    }
    actions.addBlock(newTextBlock(res.draft));
  };

  const onProblemQuery = (query: string) => {
    setProblemQuery(query);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (query.trim().length < 2) {
      setProblemResults([]);
      setSearching(false);
      return;
    }
    searchTimerRef.current = setTimeout(async () => {
      setSearching(true);
      const results = await searchProblemsForLink(query);
      setProblemResults(results);
      setSearching(false);
    }, 300);
  };

  const pickProblem = (card: ProblemCard) => {
    actions.addBlock(newProblemBlock(card.id));
    actions.discoverCards([card]);
    setProblemOpen(false);
    setProblemQuery('');
    setProblemResults([]);
  };

  const addBarClass =
    'cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50';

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
      {!solution && <div>
        <input
          value={title}
          onChange={(e) => actions.setTitle(e.target.value)}
          aria-label="Entry title"
          placeholder="Title (optional)"
          className="w-full bg-transparent text-2xl font-semibold tracking-tight text-white outline-none placeholder:text-slate-500"
        />
        <div className="mt-1 flex items-center gap-3 text-xs text-muted">
          <span>{formatDisplay(entryDate)}</span>
          <button
            type="button"
            onClick={insertActivity}
            className="cursor-pointer text-accent hover:underline"
          >
            Insert this day&apos;s activity
          </button>
          {notice && <span className="text-amber-400">{notice}</span>}
        </div>
      </div>}
      {solution && notice && <p role="status" className="text-xs text-amber-400">{notice}</p>}

      <div className="space-y-3">
        {blocks.length === 0 && (
          <p className="rounded-lg border border-dashed border-panel-border px-4 py-6 text-center text-sm text-muted">
            {emptyMessage ?? (solution ? 'Add a block to write your solution, or paste a screenshot.' : 'Empty entry — add a text block below, or paste a screenshot anywhere on this page.')}
          </p>
        )}

        {blocks.map((block, index) => (
          <div key={block.id} data-journal-block-id={block.id} className="group">
            <div className="mb-1 flex items-center justify-between">
              <div className="flex min-w-0 flex-1 items-center gap-2 pr-2">
                <span className="shrink-0 text-[10px] font-medium tracking-wider text-muted uppercase">{BLOCK_LABELS[block.type]}</span>
                <input aria-label={`Block ${index + 1} title`} value={block.title ?? ''} maxLength={MAX_BLOCK_TITLE_CHARS}
                  onChange={(event) => actions.updateBlock(block.id, (before) => ({ ...before, title: event.target.value || undefined }))}
                  placeholder="Add a block title…" className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 py-1 text-xs text-slate-200 outline-none placeholder:text-muted/60 hover:border-panel-border focus:border-accent" />
              </div>
              <BlockControls
                onMove={(dir) => actions.moveBlock(block.id, dir)}
                onRemove={() => actions.removeBlock(block.id)}
                canMoveUp={index > 0}
                canMoveDown={index < blocks.length - 1}
              />
            </div>

            {block.type === 'text' && (
              <JournalRichText
                value={block.text}
                autoFocus={focusBlockId === block.id}
                onChange={(text) =>
                  actions.updateBlock(block.id, (b) => ({ ...b, text }) as JournalBlock)
                }
              />
            )}

            {block.type === 'code' && (
              <div className="overflow-hidden rounded-lg border border-panel-border">
                <div className="flex items-center gap-2 border-b border-panel-border bg-[#12141a] px-3 py-1.5">
                  <select
                    value={block.language}
                    onChange={(e) =>
                      actions.updateBlock(
                        block.id,
                        (b) => ({ ...b, language: e.target.value }) as JournalBlock,
                      )
                    }
                    className="cursor-pointer bg-transparent text-xs text-slate-300 outline-none"
                  >
                    {CODE_LANGUAGES.map((language) => (
                      <option key={language} value={language} className="bg-[#0b0d12]">
                        {language}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  value={block.code}
                  autoFocus={focusBlockId === block.id}
                  onChange={(e) =>
                    actions.updateBlock(
                      block.id,
                      (b) => ({ ...b, code: e.target.value }) as JournalBlock,
                    )
                  }
                  spellCheck={false}
                  rows={6}
                  placeholder="Paste or type code…"
                  className="w-full resize-y bg-[#0b0d12] p-3 font-mono text-[13px] leading-relaxed text-slate-200 outline-none placeholder:text-slate-500"
                />
                {block.language === 'python' && <PythonRunPanel code={block.code} />}
              </div>
            )}

            {block.type === 'board' && (
              <div className="relative h-[420px] overflow-hidden rounded-lg border border-panel-border">
                <ExcalidrawCanvas
                  initialScene={block.scene}
                  onChange={(scene) =>
                    actions.updateBlock(
                      block.id,
                      (b) =>
                        ({
                          ...b,
                          scene,
                        }) as JournalBlock,
                    )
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

            {block.type === 'embed' && <EmbedView block={block} />}

            {block.type === 'problem' && (
              <ProblemCardView block={block} card={cards[block.problemId]} />
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-panel-border pt-4">
        <button type="button" className={addBarClass} onClick={() => actions.addBlock(newTextBlock())}>
          + Text
        </button>
        <button
          type="button"
          className={addBarClass}
          onClick={() => actions.addBlock(newCodeBlock())}
        >
          + Code
        </button>
        <button type="button" className={addBarClass} onClick={() => actions.addBlock(newBoardBlock())}>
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
        <button
          type="button"
          className={addBarClass}
          onClick={() => setProblemOpen((v) => !v)}
        >
          + Problem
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

        {problemOpen && (
          <div className="w-full space-y-2">
            <div className="flex items-center gap-2">
              <input
                value={problemQuery}
                onChange={(e) => onProblemQuery(e.target.value)}
                placeholder="Search problems by title or pattern tag…"
                className="min-w-0 flex-1 rounded-lg border border-panel-border bg-[#0b0d12] px-3 py-2 text-sm outline-none focus:border-accent"
              />
              {searching && <span className="text-xs text-muted">Searching…</span>}
            </div>
            {problemResults.length > 0 && (
              <ul className="overflow-hidden rounded-lg border border-panel-border">
                {problemResults.map((card) => (
                  <li key={card.id} className="border-b border-panel-border last:border-b-0">
                    <button
                      type="button"
                      onClick={() => pickProblem(card)}
                      className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left text-sm text-slate-200 transition-colors hover:bg-white/5"
                    >
                      <span className="font-medium">{card.title}</span>
                      <span className="text-xs text-muted">{card.difficulty}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!searching && problemQuery.trim().length >= 2 && problemResults.length === 0 && (
              <p className="text-xs text-muted">No matches.</p>
            )}
          </div>
        )}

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

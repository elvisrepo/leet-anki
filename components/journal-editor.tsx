'use client';
import { NotebookZoomProvider, NotebookPaneZoom } from './notebook-zoom';
import { waitForRichTextUploads } from '@/lib/pending-rich-text-uploads';

import { useEffect, useRef, useState } from 'react';
import { pullActivityDraft, searchProblemsForLink, uploadJournalAsset } from '@/app/actions';
import { useStudyDock } from './study/dock-context';
import { NotebookBlock } from './notebook-block';
import { nextNotebookBlock } from '@/lib/notebook-blocks';
import { Button } from '@/components/ui';
import { formatDisplay } from '@/lib/dates';
import {
  newBoardBlock,
  newCodeBlock,
  newEmbedBlock,
  newImageBlock,
  newProblemBlock,
  newTextBlock,
  parseEmbed,
  MAX_BLOCKS,
  type JournalBlock,
} from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';

export interface JournalEditorActions {
  setTitle: (title: string) => void;
  addBlock: (block: JournalBlock) => void;
  insertBlock: (anchorId: string, position: 'before' | 'after', block: JournalBlock) => boolean;
  updateBlock: (id: string, updater: (block: JournalBlock) => JournalBlock) => void;
  removeBlock: (id: string) => void;
  moveBlock: (id: string, dir: -1 | 1) => void;
  discoverCards: (cards: ProblemCard[]) => void;
}

export function JournalEditor({
  entryDate,
  title,
  blocks,
  cards,
  actions,
  focusBlockId,
  solution = false,
  emptyMessage,
  onCommit,
  zoomScope,
}: {
  entryDate: string;
  title: string;
  blocks: JournalBlock[];
  cards: Record<number, ProblemCard>;
  actions: JournalEditorActions;
  focusBlockId?: string | null;
  solution?: boolean;
  emptyMessage?: string;
  onCommit?: () => Promise<boolean>;
  zoomScope?: string;
}) {
  const workspaceDock = useStudyDock();
  const dockSlots = workspaceDock?.slots;
  const dockedKeys = [...(workspaceDock?.slots.keys() ?? [])].filter(id => id.startsWith('block:')).map(id => id.slice(6)).sort().join('\0');
  const [editingIds, setEditingIds] = useState<Set<string>>(() => new Set(focusBlockId ? [focusBlockId] : []));
  useEffect(() => { if (!dockedKeys) return; const frame = requestAnimationFrame(() => setEditingIds(before => new Set([...before, ...dockedKeys.split('\0')]))); return () => cancelAnimationFrame(frame); }, [dockedKeys]);
  const [focusedId, setFocusedId] = useState<string | null>(focusBlockId ?? null);
  const [focusIntent, setFocusIntent] = useState<{ id: string; edit: boolean } | null>(focusBlockId ? { id: focusBlockId, edit: true } : null);
  const [committingId, setCommittingId] = useState<string | null>(null);
  const committing = useRef(false), alive = useRef(true);
  const current = useRef(blocks);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { current.current = blocks; }, [blocks]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const edit = (id: string) => { setEditingIds((before) => new Set(before).add(id)); setFocusedId(id); setFocusIntent({ id, edit: true }); };
  const addBlock = (block: JournalBlock) => { actions.addBlock(block); edit(block.id); };
  const insert = (anchorId: string, position: 'before' | 'after', block: JournalBlock, discovered: ProblemCard[] = []) => {
    if (!actions.insertBlock(anchorId, position, block)) { setNotice('Could not insert the block. Check the block limit or resolve any save conflict.'); return false; }
    if (discovered.length) actions.discoverCards(discovered);
    setNotice(null); edit(block.id); return true;
  };
  const finish = async (id: string, advance: boolean) => {
    if (committing.current) return;
    committing.current = true; setCommittingId(id); setNotice(null);
    try {
      if (!await waitForRichTextUploads()) { setNotice('An image upload failed. Your block stays open; add the image again or finish without it.'); return; }
      if (onCommit && !await onCommit()) { setNotice('Could not save. Your block stays open; resolve the save error and try again.'); return; }
      if (!alive.current) return;
      setEditingIds((before) => { const next = new Set(before); if (!workspaceDock?.slots.has(`block:${id}`)) next.delete(id); return next; });
      if (!advance) { setFocusedId(id); setFocusIntent({ id, edit: false }); return; }
      const target = nextNotebookBlock(current.current, id);
      if (!target) {
        if (current.current.length >= MAX_BLOCKS) setNotice(`This note has reached its ${MAX_BLOCKS}-block limit.`);
        setFocusedId(id); setFocusIntent({ id, edit: false }); return;
      }
      if (target.added) addBlock(target.added);
      else { setFocusedId(target.nextId); setFocusIntent({ id: target.nextId, edit: false }); }
    } catch { if (alive.current) setNotice('Could not save. Your block stays open; try again.'); }
    finally { committing.current = false; if (alive.current) setCommittingId(null); }
  };
  useEffect(() => {
    if (!focusIntent) return;
    let frame = 0, attempts = 0;
    const focus = () => {
      const selector = `[data-journal-block-id="${CSS.escape(focusIntent.id)}"]`;
      const node = root.current?.querySelector<HTMLElement>(selector) ?? dockSlots?.get(`block:${focusIntent.id}`)?.querySelector<HTMLElement>(selector);
      const type = current.current.find((block) => block.id === focusIntent.id)?.type;
      const target = focusIntent.edit && (type === 'text' || type === 'code') ? node?.querySelector<HTMLElement>('[contenteditable="true"],textarea') : node;
      if ((!node || !target || node.closest('[inert]')) && attempts++ < 90) { frame = requestAnimationFrame(focus); return; }
      node?.scrollIntoView({ block: 'nearest' });
      target?.focus({ preventScroll: true });
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
  }, [dockSlots, focusIntent]);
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
    const res = await pullActivityDraft(entryDate);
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
    addBlock(newProblemBlock(card.id));
    actions.discoverCards([card]);
    setProblemOpen(false);
    setProblemQuery('');
    setProblemResults([]);
  };

  const addBarClass =
    'cursor-pointer rounded-lg border border-panel-border px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50';

  return (
    <NotebookZoomProvider scope={zoomScope}><div
      ref={root}
      onFocusCapture={(event) => { const block = (event.target as Element).closest<HTMLElement>('[data-journal-block-id]'); setFocusedId(block?.dataset.journalBlockId ?? null); }}
      className="space-y-5"
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusedId(null); }}
      onPaste={(e) => {
        if (e.defaultPrevented) return;
        // Excalidraw handles paste at the document level, after this React
        // handler. Leave it the clipboard, including across docked portals.
        if (e.target instanceof Element && e.target.closest('[data-excalidraw-canvas]')) return;
        const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
        if (files.length > 0) {
          e.preventDefault();
          void uploadFiles(files);
        }
      }}
    >
      <NotebookPaneZoom />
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
      {notice && <p role="status" className="text-xs text-amber-400">{notice}</p>}

      <p className="text-[11px] text-muted">Double-click a block or press Enter to edit · Shift+Enter saves and selects the next block.</p>
      <div className="space-y-4 py-4">
        {blocks.length === 0 && (
          <p className="rounded-lg border border-dashed border-panel-border px-4 py-6 text-center text-sm text-muted">
            {emptyMessage ?? (solution ? 'Add a block to write your solution, or paste a screenshot.' : 'Empty entry — add a text block below, or paste a screenshot anywhere on this page.')}
          </p>
        )}

        {blocks.map((block, index) => (
          <NotebookBlock key={block.id} block={block} index={index} total={blocks.length} cards={cards} actions={actions}
            editing={editingIds.has(block.id) || !!workspaceDock?.slots.has(`block:${block.id}`)} focused={focusedId === block.id} saving={committingId === block.id}
            onInsert={(position, added, discovered) => insert(block.id, position, added, discovered)}
            onFocus={() => setFocusedId(block.id)} onEdit={() => edit(block.id)} onFinish={() => void finish(block.id, false)} onAdvance={() => void finish(block.id, true)} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-panel-border pt-4">
        <button type="button" className={addBarClass} onClick={() => addBlock(newTextBlock())}>
          + Rich text
        </button>
        <button
          type="button"
          className={addBarClass}
          onClick={() => addBlock(newCodeBlock())}
        >
          + Code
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
    </div></NotebookZoomProvider>
  );
}

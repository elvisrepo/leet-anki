'use client';
import dynamic from 'next/dynamic';
import type { CSSProperties } from 'react';
import { BlockZoom, useBlockZoom } from './notebook-zoom';
import { useStudyDock } from './study/dock-context';
import { NotebookBlockSurface } from './notebook-block-surface';
import { NotebookDrawingEditor } from './notebook-drawing-editor';
import { JournalBlockInsert } from './journal-block-insert';
import { BlockBody } from './journal-reader';
import { PythonRunPanel } from './python-run-panel';
import { CODE_LANGUAGES, newCodeBlock, newBoardBlock, MAX_BLOCK_TITLE_CHARS, type JournalBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';
import type { JournalEditorActions } from './journal-editor';
const JournalRichText = dynamic(() => import('./journal-rich-text').then((m) => m.JournalRichText), { ssr: false, loading: () => <p className="p-3 text-xs text-muted">Loading rich text editor…</p> });
const CodeEditor = dynamic(() => import('./notebook-code-editor').then((m) => m.NotebookCodeEditor), { ssr: false, loading: () => <p className="p-3 text-xs text-muted">Loading code editor…</p> });
const labels = { text: 'Rich text', code: 'Code', board: 'Drawing', image: 'Image', embed: 'Video', problem: 'Problem' };
const control = 'rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-white/10 hover:text-white disabled:opacity-30';
const interactive = 'a,button,input,textarea,select,iframe,summary';
export function NotebookBlock({ block, index, total, cards, actions, editing: requestedEditing, focused, saving, onEdit, onFinish, onFocus, onAdvance, onInsert }: {
  block: JournalBlock; index: number; total: number; cards: Record<number, ProblemCard>; actions: JournalEditorActions;
  onInsert: (position: 'before' | 'after', block: JournalBlock, cards?: ProblemCard[]) => boolean;
  editing: boolean; focused: boolean; saving: boolean; onEdit: () => void; onFinish: () => void; onFocus: () => void; onAdvance: () => void;
}) {
  const workspace = useStudyDock();
  const zoom = useBlockZoom(block.id);
  const docked = !!workspace?.slots.has(`block:${block.id}`);
  const editing = requestedEditing || docked;
  return <NotebookBlockSurface id={block.id}><section data-journal-block-id={block.id} style={{ '--notebook-content-zoom': zoom.percent / 100 } as CSSProperties} data-notebook-scaled-block data-selected={focused ? 'true' : undefined} data-block-mode={editing ? 'edit' : 'preview'} tabIndex={0} aria-label={`Block ${index + 1}: ${block.title || labels[block.type]}`} aria-busy={saving} onFocusCapture={onFocus}
    onKeyDownCapture={(event) => {
      if ((event.target as Element).closest('[data-expanded-drawing="true"], [data-testid="python-tutor-dialog"]')) return;
      if (event.nativeEvent.isComposing || event.keyCode === 229 || (event.target as Element).closest('[data-journal-insert-actions]')) return;
      if (event.key === 'Enter' && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); event.stopPropagation(); if (!saving) onAdvance(); }
      else if (event.key === 'Enter' && !event.shiftKey && event.target === event.currentTarget) { event.preventDefault(); onEdit(); }
    }} className={`group group/block relative min-w-0 rounded-lg ${docked ? 'flex h-full min-h-0 flex-col p-3' : 'py-4'} outline-none focus:ring-1 focus:ring-accent/50 ${focused ? 'ring-1 ring-accent/30' : ''}`}>
    {!docked && <JournalBlockInsert position="before" onInsert={(added, discovered) => onInsert('before', added, discovered)} />}
    <div className="mb-1 flex flex-wrap items-start justify-between gap-2"><div className="flex min-w-0 flex-1 items-center gap-2"><span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-muted">{labels[block.type]}</span>{editing ? <input aria-label={`Block ${index + 1} title`} value={block.title || ''} maxLength={MAX_BLOCK_TITLE_CHARS} onChange={(event) => actions.updateBlock(block.id, (before) => ({ ...before, title: event.target.value || undefined }))} placeholder="Add a block title…" className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 py-1 text-xs text-slate-200 outline-none focus:border-accent" /> : block.title && <span className="truncate text-xs font-medium text-slate-300">{block.title}</span>}</div><div className="flex max-w-full shrink-0 flex-wrap gap-0.5">{(block.type === 'text' || block.type === 'code') && <BlockZoom index={index} zoom={zoom} />}{workspace && <button type="button" disabled={saving} className={`${control} text-accent`} onClick={() => { onEdit(); if (docked) void workspace.close(`block:${block.id}`); else workspace.open({ kind: 'block', blockId: block.id }); }}>{docked ? 'Return to notebook' : 'Open in pane'}</button>}{workspace && !docked && <button type="button" className={control} onClick={() => { onEdit(); workspace.open({ kind: 'block', blockId: block.id }); workspace.api.current?.getPanel(`block:${block.id}`)?.api.maximize(); }}>Focus this block</button>}<button type="button" disabled={saving} onClick={editing ? onFinish : onEdit} className={`${control} text-accent`} aria-label={`${editing ? 'Finish editing' : 'Edit'} block ${index + 1}`}>{saving ? 'Saving…' : editing ? docked ? 'Save' : 'Done' : 'Edit'}</button>{!docked && <><button type="button" disabled={index === 0 || saving} onClick={() => actions.moveBlock(block.id, -1)} title="Move up" className={control}>↑</button><button type="button" disabled={index === total - 1 || saving} onClick={() => actions.moveBlock(block.id, 1)} title="Move down" className={control}>↓</button><button type="button" disabled={saving} onClick={() => actions.removeBlock(block.id)} title="Remove block" className={control}>✕</button></>}</div></div>
    {!editing ? <div onDoubleClickCapture={(event) => { if ((event.target as Element).closest(interactive)) return; event.preventDefault(); event.stopPropagation(); onEdit(); }} onPointerDown={(event) => { if (!(event.target as Element).closest(interactive)) event.currentTarget.parentElement?.focus({ preventScroll: true }); }} className={block.type === 'code' && block.code.trim() ? 'relative min-h-16' : 'relative min-h-16 rounded-lg border border-panel-border bg-[#0b0d12] p-3'}>
      {block.type === 'text' && !block.text.trim() || block.type === 'code' && !block.code.trim() ? <p className="text-xs text-muted">Empty {labels[block.type].toLowerCase()} block · double-click or press Enter to edit.</p> : <BlockBody block={block} cards={cards} drawingViewKey={`block:${block.id}`} />}
      {block.type === 'board' && <div aria-hidden="true" className="absolute inset-0" />}
    </div> : <div className={docked ? 'min-h-0 flex-1 overflow-y-auto' : undefined}>
      {block.type === 'text' && <div data-notebook-rich-editor><JournalRichText onInsertBlock={kind => onInsert('after', kind === 'code' ? newCodeBlock() : newBoardBlock())} value={block.text} autoFocus={focused} onChange={(text) => actions.updateBlock(block.id, (before) => ({ ...before, text }) as JournalBlock)} /></div>}
      {block.type === 'code' && <PythonRunPanel code={block.code}>{({ runControl, output }) => <CodeEditor
        value={block.code} language={block.language} focused={focused} scale={zoom.percent / 100}
        onChange={(code) => actions.updateBlock(block.id, (before) => ({ ...before, code }) as JournalBlock)}
        languageControl={<select aria-label="Code block language" value={block.language} onChange={(event) => actions.updateBlock(block.id, (before) => ({ ...before, language: event.target.value }) as JournalBlock)} className="max-w-32 bg-transparent text-xs text-slate-300 outline-none">{CODE_LANGUAGES.map((language) => <option key={language} value={language} className="bg-[#0b0d12]">{language}</option>)}</select>}
        runControl={block.language === 'python' ? runControl : null}
        output={block.language === 'python' ? output : null}
      />}</PythonRunPanel>}
      {block.type === 'board' && <NotebookDrawingEditor viewKey={`block:${block.id}`} docked={docked} scene={block.scene} title={block.title} onChange={(scene) => actions.updateBlock(block.id, (before) => ({ ...before, scene }) as JournalBlock)} />}
      {['image','embed','problem'].includes(block.type) && <BlockBody block={block} cards={cards} drawingViewKey={`block:${block.id}`} />}
    </div>}
    {!docked && <JournalBlockInsert position="after" onInsert={(added, discovered) => onInsert('after', added, discovered)} />}
  </section></NotebookBlockSurface>;
}

'use client';

import { NotebookZoomProvider, NotebookPaneZoom, BlockZoom, useBlockZoom } from './notebook-zoom';
import type { CSSProperties } from 'react';
import { memo, useEffect, useRef, useState } from 'react';
import { type Components } from 'react-markdown';
import { KnowledgeMarkdown } from './knowledge-markdown';
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
import { EmbedView, ProblemCardView } from '@/components/journal-blocks';
import { JournalBlockToolbar } from '@/components/journal-block-toolbar';
import { JournalBlockInsert } from '@/components/journal-block-insert';
import { PythonRunPanel } from '@/components/python-run-panel';
import { cn } from '@/lib/cn';
import type { CodeBlock, JournalBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';

const MARKDOWN_COMPONENTS: Components = {
  h1: (props) => <h1 className="mt-4 mb-3 text-2xl font-semibold text-white" {...props} />,
  h2: (props) => <h2 className="mt-6 mb-2 text-xl font-semibold text-white" {...props} />,
  h3: (props) => <h3 className="mt-4 mb-2 text-base font-semibold text-white" {...props} />,
  p: (props) => <p className="my-2 leading-relaxed text-slate-200" {...props} />,
  ul: (props) => <ul className="my-2 list-disc pl-5 text-slate-200" {...props} />,
  ol: (props) => <ol className="my-2 list-decimal pl-5 text-slate-200" {...props} />,
  li: (props) => <li className="my-0.5" {...props} />,
  a: ({ href, ...props }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-accent underline underline-offset-2"
      {...props}
    />
  ),
  blockquote: (props) => (
    <blockquote className="my-3 border-l-2 border-slate-500 pl-3 text-slate-300 italic" {...props} />
  ),
  hr: () => <hr className="my-4 border-panel-border" />,
  strong: (props) => <strong className="font-semibold text-white" {...props} />,
  table: (props) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...props} />
    </div>
  ),
  th: (props) => (
    <th className="border border-panel-border px-2 py-1 text-left text-slate-300" {...props} />
  ),
  td: (props) => <td className="border border-panel-border px-2 py-1 text-slate-200" {...props} />,
  pre: (props) => (
    <pre
      className="my-3 overflow-x-auto rounded-lg border border-panel-border p-3 text-[13px] leading-relaxed"
      {...props}
    />
  ),
  code: ({ className, children, ...props }) =>
    className ? (
      <code className={`${className} font-mono`} {...props}>
        {children}
      </code>
    ) : (
      <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.9em] text-slate-200" {...props}>
        {children}
      </code>
    ),
};

const INTERACTIVE_SELECTOR =
  'a, button, input, textarea, select, iframe, [role="button"], .excalidraw';

function CodeBlockView({ block }: { block: CodeBlock }) {
  const language =
    block.language && block.language !== 'plaintext' && hljs.getLanguage(block.language)
      ? block.language
      : 'plaintext';
  const html = block.code
    ? hljs.highlight(block.code, { language, ignoreIllegals: true }).value
    : '';
  return (
    <div className="overflow-hidden rounded-lg border border-panel-border">
      <div className="border-b border-panel-border bg-[#12141a] px-3 py-1.5">
        <span className="text-[10px] font-medium tracking-wider text-muted uppercase">
          {language === 'plaintext' ? 'code' : language}
        </span>
      </div>
      <pre data-notebook-code-content className="hljs overflow-x-auto p-3 text-[13px] leading-relaxed">
        <code dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
      {block.language === 'python' && <PythonRunPanel code={block.code} />}
    </div>
  );
}

export const BlockBody = memo(function BlockBody({
  block,
  cards,
  drawingViewKey,
}: {
  block: JournalBlock;
  cards: Record<number, ProblemCard>;
  drawingViewKey?: string;
}) {
  if (block.type === 'text') {
    return (
      <div data-notebook-text-content><KnowledgeMarkdown components={MARKDOWN_COMPONENTS}>
        {block.text}
      </KnowledgeMarkdown></div>
    );
  }
  if (block.type === 'code') {
    return <CodeBlockView block={block} />;
  }
  if (block.type === 'board') {
    return (
      <div className="relative h-[420px] overflow-hidden rounded-lg border border-panel-border">
        <ExcalidrawCanvas
          readOnly
          viewKey={drawingViewKey}
          initialScene={block.scene}
        />
      </div>
    );
  }
  if (block.type === 'image') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/assets/${block.assetId}`}
        alt=""
        className="block max-w-full rounded-lg border border-panel-border"
      />
    );
  }
  if (block.type === 'embed') {
    return <EmbedView block={block} />;
  }
  return <ProblemCardView block={block} card={cards[block.problemId]} />;
});

function ReaderBlock({
  block,
  cards,
  index,
  total,
  selected,
  selectedIdRef,
  suppressClickRef,
  onSelect,
  onEdit,
  onMove,
  onRemove,
  onDuplicate,
  onMoveTo,
  onInsert,
  onAdvance,
}: {
  block: JournalBlock;
  cards: Record<number, ProblemCard>;
  index: number;
  total: number;
  selected: boolean;
  selectedIdRef: { current: string | null };
  suppressClickRef: { current: string | null };
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onRemove: (id: string) => void;
  onDuplicate: (id: string) => void;
  onMoveTo: (id: string, position: 'top' | 'bottom') => void;
  onInsert: (id: string, position: 'before' | 'after', block: JournalBlock, cards?: ProblemCard[]) => void;
  onAdvance?: (id: string) => void;
}) {
  const zoom = useBlockZoom(block.id);
  return (
    <div
      data-journal-block
      data-notebook-scaled-block style={{ '--notebook-content-zoom': zoom.percent / 100 } as CSSProperties}
      tabIndex={0}
      aria-label={`Block ${index + 1}: ${block.title || block.type}`}
      onFocus={() => onSelect(block.id)}
      onKeyDownCapture={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229 || (event.target as Element).closest('[data-journal-insert-actions]')) return;
        if (event.key === 'Enter' && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && onAdvance) { event.preventDefault(); event.stopPropagation(); onAdvance(block.id); }
        else if (event.key === 'Enter' && !event.shiftKey && event.target === event.currentTarget) { event.preventDefault(); onEdit(block.id); }
      }}
      data-block-id={block.id}
      data-selected={selected ? 'true' : undefined}
      className="group/block relative"
      onPointerDownCapture={(event) => {
        suppressClickRef.current = null;
        const target = event.target as Element | null;
        if (target?.closest('[data-journal-insert-actions]')) return;
        const interactive = target?.closest(INTERACTIVE_SELECTOR);
        if (selectedIdRef.current !== block.id) {
          if (interactive) suppressClickRef.current = block.id;
          onSelect(block.id);
        }
      }}
      onClickCapture={(event) => {
        if (suppressClickRef.current !== block.id) return;
        suppressClickRef.current = null;
        event.preventDefault();
        event.stopPropagation();
      }}
      onDoubleClick={(event) => {
        const target = event.target as Element | null;
        if (target?.closest(INTERACTIVE_SELECTOR)) return;
        event.preventDefault();
        onEdit(block.id);
      }}
    >
      <JournalBlockInsert position="before" onInsert={(added, discovered) => onInsert(block.id, 'before', added, discovered)} />
      {selected && (
        <JournalBlockToolbar
          canMoveUp={index > 0}
          canMoveDown={index < total - 1}
          onMoveUp={() => onMove(block.id, -1)}
          onMoveDown={() => onMove(block.id, 1)}
          onEdit={() => onEdit(block.id)}
          onRemove={() => onRemove(block.id)}
          onDuplicate={() => onDuplicate(block.id)}
          onMoveToTop={() => onMoveTo(block.id, 'top')}
          onMoveToBottom={() => onMoveTo(block.id, 'bottom')}
        />
      )}

      {block.type === 'embed' && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute inset-0 z-10 rounded-lg',
            selected ? 'pointer-events-none' : 'cursor-pointer',
          )}
        />
      )}

      <div
        className={cn(
          'relative rounded-xl',
          block.type === 'text' && 'px-2 py-3',
          block.type === 'image' && 'w-fit max-w-full',
          selected && 'ring-2 ring-accent ring-offset-2 ring-offset-[#0b0d12]',
        )}
      >
        {(block.type === 'text' || block.type === 'code') && <div className="mb-2 flex justify-end"><BlockZoom index={index} zoom={zoom} /></div>}
        {block.title && <p className="mb-3 break-words text-sm font-semibold text-slate-200">{block.title}</p>}
        <BlockBody block={block} cards={cards} />
      </div>
      <JournalBlockInsert position="after" onInsert={(added, discovered) => onInsert(block.id, 'after', added, discovered)} />
    </div>
  );
}

export function JournalReader({
  blocks,
  cards,
  onMoveBlock,
  onRemoveBlock,
  onEditBlock,
  onDuplicateBlock,
  onMoveBlockTo,
  onInsertBlock,
  onAdvanceBlock,
  zoomScope,
}: {
  blocks: JournalBlock[];
  cards: Record<number, ProblemCard>;
  onMoveBlock: (id: string, dir: -1 | 1) => void;
  onRemoveBlock: (id: string) => void;
  onEditBlock: (id: string) => void;
  onDuplicateBlock: (id: string) => string | null;
  onMoveBlockTo: (id: string, position: 'top' | 'bottom') => void;
  onInsertBlock: (id: string, position: 'before' | 'after', block: JournalBlock, cards?: ProblemCard[]) => void;
  onAdvanceBlock?: (id: string) => void;
  zoomScope?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const suppressClickRef = useRef<string | null>(null);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest('[data-journal-block]')) {
        selectedIdRef.current = null;
        setSelectedId(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      selectedIdRef.current = null;
      setSelectedId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedId]);

  const selectBlock = (id: string) => {
    selectedIdRef.current = id;
    setSelectedId(id);
  };

  const clearSelection = () => {
    selectedIdRef.current = null;
    setSelectedId(null);
  };

  return (
    <NotebookZoomProvider scope={zoomScope}><div className="space-y-10 pt-10 pb-4 max-sm:space-y-14 max-sm:pt-14"><NotebookPaneZoom />
      {blocks.length === 0 && (
        <p className="rounded-lg border border-dashed border-panel-border px-4 py-6 text-center text-sm text-muted">
          Empty entry — switch to Edit to add content.
        </p>
      )}

      {blocks.map((block, index) => (
        <ReaderBlock
          key={block.id}
          block={block}
          cards={cards}
          index={index}
          total={blocks.length}
          selected={selectedId === block.id}
          selectedIdRef={selectedIdRef}
          suppressClickRef={suppressClickRef}
          onSelect={selectBlock}
          onEdit={(id) => {
            clearSelection();
            onEditBlock(id);
          }}
          onMove={onMoveBlock}
          onRemove={(id) => {
            onRemoveBlock(id);
            if (selectedIdRef.current === id) clearSelection();
          }}
          onDuplicate={(id) => {
            const nextId = onDuplicateBlock(id);
            if (nextId) selectBlock(nextId);
          }}
          onMoveTo={onMoveBlockTo}
          onInsert={onInsertBlock}
          onAdvance={onAdvanceBlock}
        />
      ))}
    </div></NotebookZoomProvider>
  );
}

/** Reuse the block renderers without editing/reordering controls for saved snapshots. */
export function ReadOnlyJournalBlocks({ blocks, cards }: { blocks: JournalBlock[]; cards: Record<number, ProblemCard> }) {
  return <div className="space-y-5">{blocks.map((block) => <div key={block.id}>{block.title && <h3 className="mb-2 text-sm font-medium text-muted">{block.title}</h3>}<BlockBody block={block} cards={cards} /></div>)}</div>;
}

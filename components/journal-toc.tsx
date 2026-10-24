'use client';
import { useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { journalTableOfContents, type JournalTocHeading } from '@/lib/journal-toc';
import type { JournalBlock } from '@/lib/journal';
import { cn } from '@/lib/cn';

export function JournalToc({ blocks, problemTitles, beforeJump, scopeSelector = '[data-testid="journal-entry-view"]', label = 'Journal table of contents' }: { blocks: JournalBlock[]; problemTitles: ReadonlyMap<number, string>; beforeJump: () => void; scopeSelector?: string; label?: string }) {
  const items = useMemo(() => journalTableOfContents(blocks, problemTitles), [blocks, problemTitles]);
  const [active, setActive] = useState('');
  const highlight = useRef<Animation | null>(null);
  const jump = (blockId: string, heading?: JournalTocHeading) => {
    setActive(heading?.id ?? blockId);
    beforeJump();
    // Let the mobile dialog close and restore focus before focusing the destination.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const scope = document.querySelector(scopeSelector);
      const block = scope?.querySelector<HTMLElement>(`[data-journal-block-id="${CSS.escape(blockId)}"], [data-block-id="${CSS.escape(blockId)}"]`);
      if (!block) return;
      const target = heading ? [...block.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')].filter((node) => node.getClientRects().length)[heading.index] ?? block : block;
      const editable = block.querySelector<HTMLElement & { editor?: Editor }>('[contenteditable="true"]');
      if (heading && editable?.getClientRects().length && editable.editor) {
        let index = 0, position: number | undefined;
        editable.editor.state.doc.descendants((node, pos) => { if (node.type.name === 'heading') { if (index === heading.index) position = pos + 1; index++; } });
        if (position !== undefined) { editable.editor.commands.setTextSelection(position); editable.editor.view.focus(); }
      } else { target.tabIndex = -1; target.focus({ preventScroll: true }); }
      target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
      highlight.current?.cancel();
      highlight.current = target.animate([{ outline: '2px solid #8b7cf7', outlineOffset: '4px' }, { outline: '2px solid transparent', outlineOffset: '4px' }], { duration: 1400 });
    }));
  };
  const renderHeadings = (headings: JournalTocHeading[]) => !!headings.length && <ul className="ml-3 space-y-0.5 border-l border-panel-border pl-3">{headings.map((heading) => <li key={heading.id}><button type="button" aria-current={active === heading.id ? 'location' : undefined} onClick={() => jump(heading.blockId, heading)} className={cn('w-full break-words rounded px-2 py-1.5 text-left text-xs hover:bg-white/5', active === heading.id ? 'text-accent' : 'text-muted')}>{heading.text}</button>{renderHeadings(heading.children)}</li>)}</ul>;
  return <nav aria-label={label}><p className="mb-3 text-[11px] text-muted">{items.length} block{items.length === 1 ? '' : 's'} · Click to jump</p><ol className="space-y-2">{items.map((item, index) => <li key={item.id} data-toc-block-id={item.id}><button type="button" aria-current={active === item.id ? 'location' : undefined} onClick={() => jump(item.id)} className={cn('flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-white/5', active === item.id && 'bg-accent/10')}><span className="mt-0.5 w-4 shrink-0 text-[10px] tabular-nums text-muted">{index + 1}</span><span className={cn('min-w-0 break-words text-xs font-medium', active === item.id ? 'text-accent' : 'text-slate-200')}>{item.title}</span></button>{renderHeadings(item.headings)}</li>)}</ol>{!items.length && <p className="text-xs leading-relaxed text-muted">Add a block to start your table of contents. Every block will appear here.</p>}</nav>;
}

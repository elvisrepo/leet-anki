'use client';

import { cn } from '@/lib/cn';

export function JournalBlockInsert({
  position,
  onInsert,
}: {
  position: 'before' | 'after';
  onInsert: (type: 'text' | 'code') => void;
}) {
  return (
    <div
      data-journal-insert-actions={position}
      role="group"
      aria-label={`Insert block ${position}`}
      className={cn(
        'pointer-events-none absolute inset-x-0 z-20 flex h-8 items-center gap-3 opacity-0 transition-opacity group-hover/block:opacity-100 group-focus-within/block:opacity-100 group-data-[selected=true]/block:opacity-100',
        position === 'before' ? '-top-4' : '-bottom-4',
      )}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <span aria-hidden="true" className="h-px min-w-0 flex-1 bg-panel-border" />
      <div className="pointer-events-none flex shrink-0 items-center gap-2 group-hover/block:pointer-events-auto group-focus-within/block:pointer-events-auto group-data-[selected=true]/block:pointer-events-auto">
        {(['code', 'text'] as const).map((type) => (
          <button
            key={type}
            type="button"
            aria-label={`Insert ${type} block ${position}`}
            onClick={() => onInsert(type)}
            className="cursor-pointer rounded-full border border-panel-border bg-background px-3 py-1 text-xs font-medium text-accent shadow-sm transition-colors hover:border-accent hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            + {type === 'code' ? 'Code' : 'Text'}
          </button>
        ))}
      </div>
      <span aria-hidden="true" className="h-px min-w-0 flex-1 bg-panel-border" />
    </div>
  );
}

'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

function Icon({ path, className }: { path: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={path} />
    </svg>
  );
}

function ToolButton({
  label,
  title,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-default disabled:opacity-30',
        danger && 'hover:bg-rose-500/10 hover:text-rose-300',
      )}
    >
      {children}
    </button>
  );
}

export function JournalBlockToolbar({
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onEdit,
  onRemove,
  onDuplicate,
  onMoveToTop,
  onMoveToBottom,
}: {
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMoveToTop: () => void;
  onMoveToBottom: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  const menuItem =
    'flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-default disabled:opacity-30';

  return (
    <div
      data-testid="journal-block-toolbar"
      role="toolbar"
      aria-label="Block actions"
      className="absolute right-0 bottom-full z-30 mb-1 flex items-center gap-0.5 rounded-lg border border-panel-border bg-[#12141a] p-1 shadow-xl shadow-black/30 max-sm:mb-5"
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <ToolButton
        label="Move block up"
        title="Move block up"
        disabled={!canMoveUp}
        onClick={onMoveUp}
      >
        <Icon path="M12 19V5M5 12l7-7 7 7" className="h-4 w-4" />
      </ToolButton>
      <ToolButton
        label="Move block down"
        title="Move block down"
        disabled={!canMoveDown}
        onClick={onMoveDown}
      >
        <Icon path="M12 5v14M19 12l-7 7-7-7" className="h-4 w-4" />
      </ToolButton>
      <span className="mx-0.5 h-5 w-px bg-panel-border" />
      <ToolButton label="Edit block" title="Edit block" onClick={onEdit}>
        <Icon
          path="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"
          className="h-4 w-4"
        />
      </ToolButton>
      <ToolButton label="Delete block" title="Delete block" danger onClick={onRemove}>
        <Icon
          path="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"
          className="h-4 w-4"
        />
      </ToolButton>
      <div ref={menuRef} className="relative">
        <ToolButton
          label="More block actions"
          title="More block actions"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Icon path="M5 12h.01M12 12h.01M19 12h.01" className="h-4 w-4" />
        </ToolButton>
        {menuOpen && (
          <div className="absolute right-0 top-full z-40 mt-1 w-44 overflow-hidden rounded-lg border border-panel-border bg-[#12141a] py-1 shadow-xl shadow-black/30">
            <button
              type="button"
              className={menuItem}
              onClick={() => {
                setMenuOpen(false);
                onDuplicate();
              }}
            >
              Duplicate
            </button>
            <button
              type="button"
              className={menuItem}
              disabled={!canMoveUp}
              onClick={() => {
                setMenuOpen(false);
                onMoveToTop();
              }}
            >
              Move to top
            </button>
            <button
              type="button"
              className={menuItem}
              disabled={!canMoveDown}
              onClick={() => {
                setMenuOpen(false);
                onMoveToBottom();
              }}
            >
              Move to bottom
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

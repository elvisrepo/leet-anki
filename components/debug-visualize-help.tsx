'use client';

import { useEffect, useRef, useState } from 'react';

interface HelpPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

export function DebugVisualizeHelp() {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<HelpPosition | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | null>(null);

  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const openHelp = () => {
    cancelClose();
    setOpen(true);
  };

  const closeSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpen(false), 140);
  };

  useEffect(() => {
    if (!open) return;

    const update = () => {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 16);
      const estimatedHeight = 280;
      const below = rect.bottom + 8;
      const top =
        below + estimatedHeight <= window.innerHeight - 8
          ? below
          : Math.max(8, rect.top - estimatedHeight - 8);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      setPosition({
        left,
        top,
        width,
        maxHeight: Math.max(160, window.innerHeight - top - 8),
      });
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => () => cancelClose(), []);

  return (
    <div
      ref={wrapperRef}
      className="inline-flex"
      onMouseEnter={openHelp}
      onMouseLeave={closeSoon}
    >
      <button
        ref={buttonRef}
        type="button"
        data-testid="debug-visualize-help-button"
        aria-label="When to use Debug versus Visualize"
        aria-expanded={open}
        aria-controls="debug-visualize-help"
        aria-describedby={open ? 'debug-visualize-help' : undefined}
        title="When to use Debug versus Visualize"
        onClick={openHelp}
        onFocus={openHelp}
        onBlur={(event) => {
          if (!wrapperRef.current?.contains(event.relatedTarget as Node)) closeSoon();
        }}
        className="grid h-[22px] w-[22px] cursor-pointer place-items-center rounded-full border border-panel-border text-[11px] font-semibold text-muted transition-colors hover:border-sky-500/40 hover:text-sky-300 focus:border-sky-500/60 focus:text-sky-300 focus:outline-none"
      >
        ?
      </button>

      {open && position && (
        <div
          id="debug-visualize-help"
          role="tooltip"
          data-testid="debug-visualize-help"
          onMouseEnter={openHelp}
          onMouseLeave={closeSoon}
          style={{
            left: position.left,
            top: position.top,
            width: position.width,
            maxHeight: position.maxHeight,
          }}
          className="fixed z-50 overflow-y-auto rounded-xl border border-panel-border bg-panel p-3 text-left shadow-2xl"
        >
          <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            Debug vs Visualize
          </p>
          <div className="mt-2 space-y-2">
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2">
              <p className="text-[11px] font-medium text-amber-300">Debug</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                Pause at breakpoints, step in/over/out, and inspect locals and the call stack
                together in the Debug panel. Drag its top edge to resize it (ArrowUp/ArrowDown when
                focused), or double-click to reset. Click a stack frame to jump to its line and
                inspect the locals for that frame. Use it when the solution is wrong and you need to
                inspect real execution. Runs locally in this browser; 20s limit.
              </p>
            </div>
            <div className="rounded-lg border border-sky-500/20 bg-sky-500/5 p-2">
              <p className="text-[11px] font-medium text-sky-300">Visualize</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                Opens Python Tutor to step through a short snippet with frames, heap objects,
                pointers and aliasing. Use it to understand how lists, dicts, trees or linked
                lists change. Runs on pythontutor.com; ~2k chars / 1,000 steps.
              </p>
            </div>
          </div>
          <p className="mt-2 border-t border-panel-border pt-2 text-[10.5px] leading-relaxed text-muted">
            Rule of thumb: Debug to fix correctness; Visualize to see memory.
          </p>
        </div>
      )}
    </div>
  );
}

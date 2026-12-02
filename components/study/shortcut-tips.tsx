'use client';

import { useEffect, useId, useRef, useState } from 'react';
import s from './dock-workspace.module.css';

export function StudyShortcutTips() {
  const tooltipId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>();

  const show = () => {
    const bounds = trigger.current?.getBoundingClientRect();
    if (bounds) setPosition({ left: bounds.left, top: bounds.bottom });
  };
  const hide = () => setPosition(undefined);
  const open = Boolean(position);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      hide();
      if (document.activeElement === trigger.current) event.preventDefault();
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) hide();
    };
    window.addEventListener('keydown', dismiss, true);
    window.addEventListener('pointerdown', outside);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('keydown', dismiss, true);
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  return <div ref={wrapper} className={s.shortcutHelp}
    onPointerEnter={event => { if (event.pointerType !== 'touch') show(); }}
    onPointerLeave={() => { if (document.activeElement !== trigger.current) hide(); }}>
    <button ref={trigger} type="button" aria-describedby={open ? tooltipId : undefined} onFocus={show} onBlur={hide} onClick={show}>Shortcuts</button>
    {position && <div id={tooltipId} role="tooltip" data-study-shortcut-tip className={s.shortcutTip} style={{ left: `clamp(8px, ${position.left}px, max(8px, calc(100vw - 328px)))`, top: position.top }}>
      <dl>
        <dt>Quick Open</dt><dd><kbd>Ctrl / ⌘ + P</kbd></dd>
        <dt>Find in Files</dt><dd><kbd>Ctrl / ⌘ + Shift + F</kbd></dd>
        <dt>Open at a line</dt><dd><code>characters.ts:120</code></dd>
        <dt>Previous / next diff change</dt><dd><kbd>↑</kbd> <kbd>↓</kbd> buttons</dd>
      </dl>
    </div>}
  </div>;
}

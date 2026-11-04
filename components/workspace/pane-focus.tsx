'use client';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { DockviewDefaultTab, type DockviewApi, type IDockviewPanelHeaderProps } from 'dockview-react';

/** Uses Dockview's reversible group maximize so editors and split proportions survive. */
export function FocusablePaneTab({ onClose, ...props }: IDockviewPanelHeaderProps & { onClose(): void }) {
  return <DockviewDefaultTab {...props} closeActionOverride={onClose} title="Double-click to maximize or restore this pane" onDoubleClick={event => {
    if ((event.target as Element).closest('button')) return;
    event.preventDefault(); event.stopPropagation();
    props.api.setActive();
    if (props.api.isMaximized()) props.api.exitMaximized(); else props.api.maximize();
  }} />;
}
export function PaneFocusControls({ api }: { api: DockviewApi | null }) {
  const subscribe = useCallback((notify: () => void) => {
    if (!api) return () => {};
    const maximized = api.onDidMaximizedGroupChange(notify), active = api.onDidActivePanelChange(notify);
    return () => { maximized.dispose(); active.dispose(); };
  }, [api]);
  const snapshot = useSyncExternalStore(subscribe, () => api?.hasMaximizedGroup() ? 'maximized' : api?.activePanel?.id ?? '', () => '');
  const maximized = snapshot === 'maximized';
  useEffect(() => {
    if (!api) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !api.hasMaximizedGroup()) return;
      // Let editors, graph selections, and dialogs keep their own Escape behavior.
      if (document.querySelector('dialog[open]') || event.target instanceof Element && event.target.closest('input,textarea,[contenteditable],.monaco-editor,.xterm,.excalidraw,.react-flow,[role="dialog"]')) return;
      event.preventDefault(); api.exitMaximizedGroup();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [api]);
  return <button type="button" disabled={!snapshot} aria-pressed={maximized} title={maximized ? 'Restore the surrounding panes and previous split sizes' : 'Maximize the active pane; you can also double-click its tab'} onClick={() => {
    if (api?.hasMaximizedGroup()) api.exitMaximizedGroup(); else api?.activePanel?.api.maximize();
  }}>{maximized ? 'Restore panes' : 'Maximize pane'}</button>;
}

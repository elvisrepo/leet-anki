/** Native web views must yield to overlays, but not to Excalidraw's inline tool panels. */
export function browserPaneOccluded(slot: HTMLElement, root: Document = document): boolean {
  const bounds = slot.getBoundingClientRect();
  for (const overlay of root.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [aria-label="Study context"], [data-expanded-drawing="true"], [data-workspace-menu][open], [data-solve-timer-alert], [data-study-shortcut-tip]')) {
    if (!overlay.checkVisibility({ visibilityProperty: true }) || overlay.closest('[hidden], [inert]')) continue;
    if (!overlay.matches('[data-solve-timer-alert], [data-study-shortcut-tip]') && (!overlay.closest('.excalidraw') || overlay.closest('.Modal'))) return true;
    const rect = overlay.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.left < bounds.right && rect.right > bounds.left && rect.top < bounds.bottom && rect.bottom > bounds.top) return true;
  }
  return false;
}

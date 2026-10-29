'use client';
import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/** Locate saved content after its page/lazy editor has mounted; never starts editing. */
export function SearchResultFocus() {
  const params = useSearchParams(), pathname = usePathname();
  const focus = params.get('focus');
  useEffect(() => {
    if (!focus || focus.length > 300) return;
    const separator = focus.indexOf(':'), kind = focus.slice(0, separator), id = focus.slice(separator + 1);
    if (!id || !['block', 'card', 'mistake', 'code'].includes(kind)) return;
    const selector = kind === 'block' ? `[data-journal-block-id="${CSS.escape(id)}"], [data-block-id="${CSS.escape(id)}"]`
      : kind === 'code' ? '[aria-label="Python editor"]' : `[data-search-${kind}="${CSS.escape(id)}"]`;
    let timer: ReturnType<typeof setTimeout>, tries = 0;
    const find = () => {
      if (kind === 'code') window.dispatchEvent(new Event('global-search-open-code'));
      const node = [...document.querySelectorAll<HTMLElement>(selector)].find((candidate) => !candidate.closest('[inert], [hidden]') && candidate.getClientRects().length && (kind !== 'code' || candidate.querySelector('.monaco-editor')));
      if (!node) {
        if (kind === 'code' || kind === 'block') window.dispatchEvent(new Event(`global-search-open-${kind}`));
        if (tries++ < 100) timer = setTimeout(find, 100); return;
      }
      let parent = node.parentElement;
      while (parent) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement; }
      if (!node.hasAttribute('tabindex')) node.tabIndex = -1;
      node.scrollIntoView({ block: 'center', behavior: 'instant' }); node.focus({ preventScroll: true });
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) node.animate([{ outline: '2px solid #8b7cf7', outlineOffset: '3px' }, { outline: '2px solid transparent', outlineOffset: '3px' }], { duration: 1800 });
    };
    timer = setTimeout(find, 0);
    const changed = () => { tries = 0; clearTimeout(timer); find(); };
    window.addEventListener('global-search-navigate', changed);
    return () => { clearTimeout(timer); window.removeEventListener('global-search-navigate', changed); };
  }, [focus, pathname]);
  return null;
}

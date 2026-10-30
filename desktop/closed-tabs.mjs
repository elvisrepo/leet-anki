import { webUrl, MAX_TABS } from './policy.mjs';
/** @typedef {{ url: string, pinned: boolean, index: number }} ClosedTab */

/** Session-only metadata: retain no live renderers, forms, or browser history. */
export function closedTabs() {
  /** @type {ClosedTab[]} */
  const entries = [];
  return {
    get count() { return entries.length; },
    remember(value) {
      const url = webUrl(value.url); if (!url) return;
      entries.push({ url, pinned: value.pinned === true, index: Number.isSafeInteger(value.index) ? Math.max(0, Math.min(MAX_TABS - 1, value.index)) : 0 });
      if (entries.length > 20) entries.shift();
    },
    /** @template T @param {(entry: ClosedTab) => T} open @returns {T | undefined} */
    reopen(open) {
      const entry = entries.at(-1); if (!entry) return;
      const result = open({ ...entry });
      if (result) entries.pop(); // A full strip or failed creation must keep the entry.
      return result;
    },
  };
}

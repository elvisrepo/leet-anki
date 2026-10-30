/** Per-tab, in-memory Chromium search. Never reads page HTML or calls a server. */
export function browserFind(contents, changed) {
  let state = { open: false, text: '', matches: 0, active: 0, searching: false }, request = null;
  const publish = () => changed();
  function search(text, advance = false, forward = true) {
    if (typeof text !== 'string' || text.length > 2000) throw new Error('Keep page searches under 2,000 characters.');
    const continuing = advance && text === state.text;
    state = { ...state, text, matches: continuing ? state.matches : 0, active: continuing ? state.active : 0, searching: Boolean(text) };
    request = null;
    if (text) request = contents.findInPage(text, { forward, findNext: !continuing });
    else contents.stopFindInPage('clearSelection');
    publish();
  }
  contents.on('found-in-page', (_event, result) => {
    if (!state.open || result.requestId !== request) return;
    state = { ...state, matches: result.matches, active: result.activeMatchOrdinal, searching: !result.finalUpdate }; publish();
  });
  contents.on('did-navigate', () => { request = null; state = { ...state, matches: 0, active: 0, searching: Boolean(state.open && state.text) }; publish(); });
  contents.on('did-finish-load', () => { if (state.open && state.text) search(state.text); });
  return {
    state: () => ({ ...state }), search,
    open() { state = { ...state, open: true }; if (state.text) search(state.text); else publish(); },
    close() { request = null; state = { ...state, open: false, searching: false, matches: 0, active: 0 }; if (!contents.isDestroyed()) contents.stopFindInPage('clearSelection'); publish(); },
  };
}

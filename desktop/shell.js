const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map((node) => [node.id, node]));
const paneWindow = new URLSearchParams(location.search).has('pane');
let current, dragging = false, dragPointer = null, tabSignature = '', bookmarkSignature = '';
async function command(type, extra = {}) {
  try {
    const result = await window.desktop.command({ type, ...extra });
    if (result?.error) ui.status.textContent = result.error;
  } catch { ui.status.textContent = 'Desktop connection interrupted. Restart the desktop window.'; }
}
function render(state) {
  current = state;
  const top = paneWindow || state.workspaceOnly ? 0 : 44;
  document.querySelector('.topbar').style.display = paneWindow || state.workspaceOnly ? 'none' : '';
  ui['browser-tools'].style.top = `${top}px`;
  ui.divider.style.top = `${top}px`;
  ui['quick-capture'].title = state.captureShortcut ? 'Quick capture · Ctrl/⌘+Shift+Space (works outside the app)' : 'Quick capture (global shortcut unavailable; use this button)';
  const appZoom = Math.round(state.appZoom * 100);
  ui['app-zoom'].textContent = `Zoom ${appZoom}%`;
  ui['app-zoom'].setAttribute('aria-label', `Change app zoom, currently ${appZoom} percent`);
  dragging = state.dragging;
  if (!dragging && dragPointer !== null) {
    if (ui.divider.hasPointerCapture(dragPointer)) ui.divider.releasePointerCapture(dragPointer);
    dragPointer = null;
  }
  ui.toggle.textContent = state.visible ? 'Hide browser' : 'Show browser';
  ui.toggle.setAttribute('aria-expanded', String(state.visible));
  ui['browser-tools'].hidden = !state.visible || state.docked && !paneWindow;
  ui.divider.hidden = !state.visible || state.docked || paneWindow;
  ui['browser-tools'].style.width = paneWindow ? '100%' : `${state.layout.browser.width}px`;
  ui['browser-tools'].style.height = paneWindow ? '100%' : `${state.layout.browser.y - top}px`;
  ui['app-find-form'].style.top = `${top}px`;
  ui['app-find-form'].style.width = `${state.layout.app.width}px`;
  renderAppFind(state.appFind, null, !paneWindow && state.appFind.open, state.focusFind === 'app');
  const browserFindVisible = !ui['browser-tools'].hidden && state.find.open;
  renderBrowserFind(state.find, state.active, browserFindVisible, state.focusFind === true);
  ui.divider.style.left = `${state.layout.split}px`;
  ui.divider.setAttribute('aria-valuenow', String(Math.round(state.ratio * 100)));
  ui.status.textContent = state.notice || 'Your workspace · browser sign-ins are separate from Chrome';
  ui.updates.textContent = state.updateAvailable ? 'Update available' : 'Updates';
  const signature = JSON.stringify(state.tabs);
  if (signature !== tabSignature) {
  tabSignature = signature;
  ui.tabs.replaceChildren();
  for (const tab of state.tabs) {
    const group = document.createElement('div'); group.className = `tab${tab.id === state.active ? ' active' : ''}${tab.pinned ? ' pinned' : ''}`;
    const title = tab.title || new URL(tab.url).hostname;
    const select = document.createElement('button'); select.type = 'button'; select.className = 'select'; select.setAttribute('role', 'tab'); select.setAttribute('aria-selected', String(tab.id === state.active)); select.setAttribute('aria-label', `${tab.pinned ? 'Pinned tab: ' : ''}${title}`); select.setAttribute('aria-haspopup', 'menu'); select.textContent = tab.pinned ? (Array.from(title.trim())[0] || '•').toUpperCase() : title; select.title = `${title}\n${tab.url}${tab.pinned ? '\nPinned · right-click to unpin' : '\nRight-click to pin'}`; select.onclick = () => void command('activate', { id: tab.id });
    group.oncontextmenu = event => { event.preventDefault(); void command('tab-context', { id: tab.id }); };
    select.onkeydown = event => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); void command('tab-context', { id: tab.id }); } };
    const close = document.createElement('button'); close.type = 'button'; close.className = 'close'; close.textContent = '×'; close.setAttribute('aria-label', `Close ${tab.title || 'tab'}`); close.onclick = () => void command('close', { id: tab.id });
    group.append(select); if (!tab.pinned) group.append(close); ui.tabs.append(group);
  }
  }
  const active = state.tabs.find((tab) => tab.id === state.active);
  ui['send-study'].disabled = !/^https?:\/\//.test(active?.url || '');
  ui['site-zoom'].textContent = `${Math.round(state.zoom * 100)}%`;
  ui['site-zoom'].disabled = !/^https?:\/\//.test(active?.url || '');
  ui['site-zoom'].setAttribute('aria-label', `Change site zoom, currently ${Math.round(state.zoom * 100)} percent`);
  const saved = state.bookmarks.some(item => item.url === active?.url);
  ui['bookmark-star'].textContent = saved ? '★' : '☆'; ui['bookmark-star'].setAttribute('aria-label', saved ? 'Edit bookmark for this page' : 'Bookmark this page'); ui['bookmark-star'].disabled = !/^https?:\/\//.test(active?.url || '');
  const bookmarkState = JSON.stringify(state.bookmarks);
  if (bookmarkState !== bookmarkSignature) {
    bookmarkSignature = bookmarkState; ui.bookmarks.replaceChildren();
    const folders = new Set();
    for (const item of state.bookmarks) {
      if (item.folder && folders.has(item.folder)) continue;
      const node = document.createElement('button'); node.type = 'button'; node.className = 'bookmark';
      if (item.folder) { folders.add(item.folder); node.textContent = `▸ ${item.folder}`; node.title = item.folder; node.onclick = () => void command('bookmark-folder', { folder: item.folder }); }
      else { node.textContent = item.title; node.title = `${item.title}\n${item.url}`; node.onclick = event => void command('bookmark-open', { id: item.id, newTab: event.ctrlKey || event.metaKey }); node.oncontextmenu = event => { event.preventDefault(); void command('bookmark-context', { id: item.id }); }; }
      ui.bookmarks.append(node);
    }
    if (!state.bookmarks.length) { const hint = document.createElement('span'); hint.className = 'bookmark-hint'; hint.textContent = '☆ Save useful pages here'; ui.bookmarks.append(hint); }
  }
  if (document.activeElement !== ui.address) ui.address.value = active?.url || '';
  ui['connection-info'].textContent = active?.failures ? `ⓘ ${active.failures}` : 'ⓘ';
  ui.back.disabled = !active?.back; ui.forward.disabled = !active?.forward;
  ui['new-tab'].disabled = state.tabs.length >= state.maxTabs;
  ui['reopen-tab'].disabled = !state.closedTabCount || state.tabs.length >= state.maxTabs;
  ui['browser-error'].hidden = !active?.error;
  ui['browser-error'].textContent = active?.error ? `${active.error} Try Reload, or open the page in your default browser using ↗.` : '';
  if (state.focusAddress) { ui.address.focus(); ui.address.select(); }
}
ui.toggle.onclick = () => void command('toggle');
ui['app-zoom'].onclick = () => void command('app-zoom-menu');
ui.chatgpt.onclick = () => void command('chatgpt');
ui['new-tab'].onclick = () => void command('new');
ui['reopen-tab'].onclick = () => void command('tab-reopen');
ui['send-study'].onclick = () => void command('send-study');
ui.back.onclick = () => void command('back'); ui.forward.onclick = () => void command('forward'); ui.reload.onclick = () => void command('reload'); ui.external.onclick = () => void command('external');
ui['connection-info'].onclick = () => void command('connection-info');
ui['address-form'].onsubmit = (event) => { event.preventDefault(); void command('navigate', { url: ui.address.value }); ui.address.blur(); };
ui.divider.onpointerdown = (event) => { if (event.button !== 0) return; event.preventDefault(); dragging = true; dragPointer = event.pointerId; if (event.isTrusted) ui.divider.setPointerCapture(event.pointerId); void command('drag', { active: true }); };
ui.divider.onpointermove = (event) => { if (dragging) void command('resize', { ratio: (innerWidth - event.clientX) / innerWidth }); };
const endDrag = () => { if (!dragging) return; dragging = false; void command('drag', { active: false }); };
window.addEventListener('pointerup', endDrag); window.addEventListener('pointercancel', endDrag);
ui.divider.onkeydown = (event) => { if (['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); void command('resize', { ratio: current.ratio + (event.key === 'ArrowLeft' ? 0.025 : -0.025) }); } };
ui.updates.addEventListener('click', () => void command('updates'));
ui['quick-capture'].addEventListener('click', () => void command('capture'));
ui['bookmark-star'].onclick = () => void command('bookmark-current');
ui['manage-bookmarks'].onclick = () => void command('bookmarks');
ui.extensions.onclick = () => void command('extensions');
ui['site-zoom'].onclick = () => void command('zoom-menu');
function bindFind(prefix, target) {
  const form = ui[`${prefix}find-form`], input = ui[`${prefix}find-text`], count = ui[`${prefix}find-count`];
  let timer, tab;
  input.oninput = () => {
    clearTimeout(timer);
    const query = { target, tab, text: input.value };
    timer = setTimeout(() => void command('find-query', query), 120);
  };
  function step(forward) {
    clearTimeout(timer);
    void command('find-step', { target, tab, text: input.value, forward });
  }
  function close() {
    clearTimeout(timer);
    void command('find-close', { target });
  }
  form.onsubmit = event => { event.preventDefault(); step(true); };
  ui[`${prefix}find-previous`].onclick = () => step(false);
  ui[`${prefix}find-close`].onclick = close;
  form.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    else if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); step(false); }
  };
  return (state, activeTab, shown, focus) => {
    form.hidden = !shown;
    if (!shown || tab !== activeTab) clearTimeout(timer);
    if (tab !== activeTab || document.activeElement !== input) input.value = state.text;
    tab = activeTab;
    count.textContent = !state.text ? '' : state.searching ? 'Searching…' : state.matches ? `${state.active} / ${state.matches}` : 'No matches';
    if (shown && focus) { input.focus(); input.select(); }
  };
}
const renderAppFind = bindFind('app-', 'app');
const renderBrowserFind = bindFind('', 'browser');
document.addEventListener('keydown', event => {
  if (!current || event.defaultPrevented || event.repeat || event.altKey || event.shiftKey
    || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return;
  const inBrowser = paneWindow || ui['browser-tools'].contains(event.target);
  if (inBrowser && !current.visible) return;
  event.preventDefault();
  void command('find-open', { target: inBrowser ? 'browser' : 'app' });
});
window.desktop.onState(render);
window.desktop.state().then(render).catch(() => { ui.status.textContent = 'Could not connect to desktop controls.'; });

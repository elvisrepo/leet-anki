const $ = id => document.getElementById(id);
let current, request, busy = false;
function select(value) {
  $('bookmarks-panel').hidden = value !== 'bookmarks'; $('extensions-panel').hidden = value !== 'extensions';
  $('bookmarks-tab').setAttribute('aria-pressed', String(value === 'bookmarks')); $('extensions-tab').setAttribute('aria-pressed', String(value === 'extensions'));
}
function edit(item = {}) {
  $('bookmark-id').value = item.id || ''; $('bookmark-title').value = item.title || ''; $('bookmark-url').value = item.url || ''; $('bookmark-folder').value = item.folder || '';
  $('bookmark-save').textContent = item.id ? 'Save changes' : 'Save bookmark';
}
function button(label, action) { const node = document.createElement('button'); node.type = 'button'; node.textContent = label; node.onclick = action; return node; }
function text(parent, tag, value, className) { const node = document.createElement(tag); node.textContent = value; if (className) node.className = className; parent.append(node); return node; }
async function run(action, input) {
  if (busy) return; busy = true; document.querySelectorAll('button').forEach(node => node.disabled = true);
  try { const result = await window.browserTools.run(action, input); $('message').textContent = result.ok ? result.cancelled ? '' : ['extension-popup', 'extension-options'].includes(action) ? 'Opened extension.' : 'Saved.' : result.error; $('message').className = result.ok ? '' : 'error'; if (result.ok && action === 'bookmark-save') edit(); await refresh(); }
  catch { $('message').textContent = 'Could not update browser settings. Try again.'; $('message').className = 'error'; }
  finally { busy = false; document.querySelectorAll('button').forEach(node => node.disabled = false); }
}
async function refresh() {
  current = await window.browserTools.state();
  if (current.error) { $('message').textContent = current.error; $('message').className = 'error'; }
  if (current.request !== request) { request = current.request; select(current.section); edit(current.edit || {}); }
  $('folder-names').replaceChildren(); for (const folder of new Set(current.bookmarks.map(item => item.folder).filter(Boolean))) { const option = document.createElement('option'); option.value = folder; $('folder-names').append(option); }
  $('bookmark-list').replaceChildren();
  if (!current.bookmarks.length) text($('bookmark-list'), 'p', 'No bookmarks yet. Use the star beside the browser address to add the current page.');
  for (const item of current.bookmarks) {
    const row = document.createElement('article'); row.className = 'tools-item'; text(row, 'strong', item.title); text(row, 'p', `${item.folder ? `${item.folder} · ` : ''}${item.url}`);
    const actions = document.createElement('div'); actions.className = 'actions'; actions.append(button('Edit', () => { edit(item); $('bookmark-title').focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); }), button('Remove', () => void run('bookmark-remove', { id: item.id }))); row.append(actions); $('bookmark-list').append(row);
  }
  $('extension-list').replaceChildren();
  if (!current.extensions.length) text($('extension-list'), 'p', 'No extensions added.');
  for (const item of current.extensions) {
    const row = document.createElement('article'); row.className = 'tools-item'; const heading = text(row, 'strong', item.name); text(heading, 'span', item.loaded ? 'Enabled' : item.enabled ? 'Failed to load' : 'Disabled', 'badge');
    text(row, 'p', `${item.version ? `Version ${item.version} · ` : ''}${item.directory}`); if (item.error) text(row, 'p', item.error, 'error');
    const actions = document.createElement('div'); actions.className = 'actions';
    actions.append(button(item.loaded ? 'Disable' : 'Enable', () => void run(item.loaded ? 'extension-disable' : 'extension-enable', { id: item.id })));
    if (item.popup) actions.append(button('Open extension', () => void run('extension-popup', { id: item.id })));
    if (item.options) actions.append(button('Options', () => void run('extension-options', { id: item.id })));
    actions.append(button('Remove', () => void run('extension-remove', { id: item.id }))); row.append(actions); $('extension-list').append(row);
  }
  if (busy) document.querySelectorAll('button').forEach(node => node.disabled = true);
}
$('bookmarks-tab').onclick = () => select('bookmarks'); $('extensions-tab').onclick = () => select('extensions');
$('bookmark-form').onsubmit = event => { event.preventDefault(); void run('bookmark-save', { ...($('bookmark-id').value ? { id: $('bookmark-id').value } : {}), title: $('bookmark-title').value, url: $('bookmark-url').value, folder: $('bookmark-folder').value }); };
$('bookmark-new').onclick = () => { edit(); $('bookmark-title').focus(); };
$('extension-add').onclick = () => void run('extension-add');
window.browserTools.onChange(() => void refresh());
void refresh().catch(() => { $('message').textContent = 'Browser settings are unavailable. Reopen this window to try again.'; });

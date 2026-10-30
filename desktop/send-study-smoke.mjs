import { writeFile } from 'node:fs/promises';

/** Opens and edits forms only; never submits test materials into the user DB. */
export async function sendStudySmoke({ shell, appView, browser, origin }) {
  shell.show(); shell.focus();
  let checkpoint = 0;
  const wait = async check => { const step = ++checkpoint, end = Date.now() + 15000; while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Send to Study did not settle at check ${step}.`); };
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const contents = appView.webContents, originalUrl = contents.getURL();
  await contents.executeJavaScript(`window.__sendStudyPageIdentity = 'preserve'`);
  const url = `${origin}/api/desktop/health?send-study=1`;
  await browser.loadURL(url); await browser.executeJavaScript(`document.title = 'Browser reading fixture'`);
  await browser.executeJavaScript(`(() => { document.body.innerHTML = '<article><h2>Hash lookups</h2><p>Keys use a <strong>hash table</strong>.</p><ul><li>Average O(1)</li><li>Worst O(n)</li></ul><pre><code class="language-python">values = set(d.values())\\n2 in values</code></pre><p>Build once.</p></article>'; const range = document.createRange(); range.selectNodeContents(document.querySelector('article')); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); })()`);
  await contents.executeJavaScript(`document.addEventListener('leetanki:send-study', event => { window.__studySelectionSmoke = event.detail.selection; })`);
  await shell.webContents.executeJavaScript(`document.getElementById('send-study').click()`);
  await wait(() => contents.executeJavaScript(`!!document.querySelector('dialog[open] [aria-label="Study topic for material"]')`));
  const initial = await contents.executeJavaScript(`({ title: document.querySelector('[aria-label="Material title"]').value, url: document.querySelector('[aria-label="Material URL"]').value, kind: [...document.querySelectorAll('dialog[open] button[aria-pressed="true"]')].map(node => node.textContent).join(''), marker: window.__sendStudyPageIdentity })`);
  assert(initial.url === url && initial.title === 'Browser reading fixture' && initial.kind === 'Web link', 'The current page must prefill title, link, and material kind.');
  assert(await contents.executeJavaScript(`document.querySelector('[aria-label="Include selected content in notes"]')?.checked && window.__studySelectionSmoke?.html.includes('<pre>') && window.__studySelectionSmoke?.html.includes('language-python') && window.__studySelectionSmoke?.text.includes('Hash lookups')`), 'Selected content and code formatting must reach the form and be included by default.');
  await writeFile('/tmp/leetanki-send-study-selection.png', (await contents.capturePage()).toPNG());
  assert(contents.getURL() === originalUrl && initial.marker === 'preserve', 'Sending a page must leave the current app document mounted.');
  await contents.executeJavaScript(`document.querySelector('[aria-label="Material title"]').focus(); document.querySelector('[aria-label="Material title"]').select()`); await contents.insertText('Edited title');
  const duplicate = await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'send-study' })`);
  assert(duplicate.error?.includes('Finish or close'), 'A second send must not overwrite an active material form.');
  assert(await contents.executeJavaScript(`document.querySelector('[aria-label="Material title"]').value === 'Edited title'`), 'Editing the form must be preserved.');
  await contents.executeJavaScript(`document.querySelector('[aria-label="Close add material"]').click()`);
  await wait(() => contents.executeJavaScript(`!document.querySelector('dialog[open]')`));
  await contents.executeJavaScript(`document.dispatchEvent(new CustomEvent('leetanki:send-study', { detail: { id: 'youtube-smoke', title: 'YouTube lesson', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } }))`);
  await wait(() => contents.executeJavaScript(`!!document.querySelector('dialog[open] [aria-label="Material URL"]') && [...document.querySelectorAll('dialog[open] button[aria-pressed="true"]')].some(node => node.textContent === 'YouTube')`));
  assert(await contents.executeJavaScript(`!document.querySelector('[aria-label="Include selected content in notes"]')`), 'A link-only send must not retain the earlier selection.');
  await writeFile('/tmp/leetanki-send-to-study.png', (await contents.capturePage()).toPNG());
  await contents.executeJavaScript(`document.querySelector('[aria-label="Close add material"]').click()`);
  assert(contents.getURL() === originalUrl && browser.getURL() === url, 'Cancel must preserve both original panes.');
  return { button: true, prefill: true, selection: true, codeFormatting: true, linkOnly: true, youtube: true, editable: true, topics: true, noNavigation: true, repeatProtected: true, cancel: true };
}

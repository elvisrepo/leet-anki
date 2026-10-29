import { writeFile } from 'node:fs/promises';
/** Read-only native UI navigation, invoked only with a disposable smoke profile. */
export async function searchSmoke(appView, win) {
  const contents = appView.webContents, origin = new URL(contents.getURL()).origin;
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const wait = async (script) => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) { if (await contents.executeJavaScript(script)) return; await new Promise(resolve => setTimeout(resolve, 100)); }
    throw new Error('Search navigation did not settle.');
  };
  await contents.loadURL(origin);
  const resumeLinks = await contents.executeJavaScript(`Array.from(document.querySelectorAll('[aria-labelledby="continue-work-title"] a')).map(a => ({ href: a.getAttribute('href'), title: a.textContent.trim() }))`);
  assert(resumeLinks.length <= 3 && resumeLinks.every(item => /^\/(problems|study|notes|journal)\//.test(item.href) && item.title), 'Today must show at most three valid resume links.');
  await writeFile('/tmp/leetanki-continue-work.png', (await contents.capturePage()).toPNG());
  win.show(); contents.focus();
  await new Promise(resolve => setTimeout(resolve, 300));
  contents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] });
  contents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] });
  await wait(`document.getElementById('global-search')?.open === true`);
  await contents.executeJavaScript(`(() => { const filter = document.querySelector('#global-search select'); filter.value = 'code'; filter.dispatchEvent(new Event('change', { bubbles: true })); localStorage.setItem('leetanki:solve-code-open', '0'); })()`);
  await wait(`!document.querySelector('#global-search [role="status"]').textContent.includes('Searching')`);
  const codes = await contents.executeJavaScript(`fetch('/api/knowledge/search?details=1&kind=code').then(r => r.json())`);
  assert(Array.isArray(codes) && codes.every(item => item.kind === 'code'), 'Working-code filtering must return only saved code.');
  await writeFile('/tmp/leetanki-unified-search.png', (await contents.capturePage()).toPNG());
  if (codes.length) {
    await contents.executeJavaScript(`document.querySelector('#global-search input').focus()`);
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'ENTER' }); contents.sendInputEvent({ type: 'keyUp', keyCode: 'ENTER' });
    await wait(`location.search.includes('focus=code') && !!document.querySelector('[aria-label="Python editor"] .monaco-editor') && document.querySelector('[aria-label="Python editor"]').getClientRects().length > 0`);
    await wait(`(() => { const pane = document.querySelector('[aria-label="Python editor"]'); return pane && (pane === document.activeElement || pane.contains(document.activeElement)); })()`);
  }
  const cards = await contents.executeJavaScript(`fetch('/api/knowledge/search?details=1&kind=card').then(r => r.json())`);
  assert(Array.isArray(cards) && cards.every(item => item.kind === 'card'), 'Card filtering must return only recall cards.');
  if (cards.length) {
    await contents.loadURL(`${origin}${cards[0].href}`);
    const id = cards[0].id.slice(5);
    await wait(`document.querySelectorAll('[data-search-card]').length === 1 && document.querySelector('[data-search-card]')?.dataset.searchCard === ${JSON.stringify(id)}`);
    await wait(`document.activeElement?.dataset.searchCard === ${JSON.stringify(id)}`);
    await writeFile('/tmp/leetanki-unified-search-card.png', (await contents.capturePage()).toPNG());
  }
  return { keyboard: true, filters: true, hiddenCodePane: Boolean(codes.length), exactCard: Boolean(cards.length), continueWork: resumeLinks.length };
}

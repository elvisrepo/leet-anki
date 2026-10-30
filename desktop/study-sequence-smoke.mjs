import { writeFile } from 'node:fs/promises';

/** Runs only against fixture IDs in a disposable database/profile. */
export async function studySequenceSmoke({ shell, appView, origin, fixture }) {
  shell.show(); shell.focus();
  const contents = appView.webContents;
  let checkpoint = 0;
  const wait = async check => { const step = ++checkpoint, end = Date.now() + 15000; while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Study sequence did not settle at check ${step}.`); };
  const state = await shell.webContents.executeJavaScript(`window.desktop.state()`);
  if (state.visible) await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'toggle' })`);
  await contents.loadURL(`${origin}/study/${fixture.topicId}`);
  await wait(() => contents.executeJavaScript(`!!document.querySelector('[data-study-drag="${fixture.c}"]') && !!document.querySelector('[data-study-continue="${fixture.a}"]')`));
  await contents.executeJavaScript(`window.__sequenceIdentity = true`);
  await contents.executeJavaScript(`(() => { window.__sequenceDragData = new DataTransfer(); document.querySelector('[data-study-drag="${fixture.c}"]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: window.__sequenceDragData })); })()`);
  await wait(() => contents.executeJavaScript(`document.querySelector('[data-study-drag="${fixture.c}"]').dataset.dragging === 'true'`));
  await contents.executeJavaScript(`(() => { const target = document.querySelector('[data-study-material="${fixture.a}"]'); const rect = target.querySelector('summary').getBoundingClientRect(); const event = type => new DragEvent(type, { bubbles: true, cancelable: true, clientY: rect.top + 1, dataTransfer: window.__sequenceDragData }); target.dispatchEvent(event('dragover')); target.dispatchEvent(event('drop')); })()`);
  await wait(() => contents.executeJavaScript(`JSON.stringify(Array.from(document.querySelectorAll('[data-study-material]')).map(node => node.dataset.studyMaterial)) === ${JSON.stringify(JSON.stringify([fixture.c, fixture.a, fixture.b]))}`));
  if (!await contents.executeJavaScript(`window.__sequenceIdentity === true && document.body.textContent.includes('Original notebook')`)) throw new Error('Reordering must preserve the current notebook and page.');
  await writeFile('/tmp/leetanki-study-sequence.png', (await contents.capturePage()).toPNG());
  await contents.executeJavaScript(`document.querySelector('[data-study-continue="${fixture.a}"]').click()`);
  await wait(() => contents.executeJavaScript(`location.pathname === '/study/${fixture.a}' && document.querySelector('nav[aria-label="Materials table of contents"] a[aria-current="page"]')?.getAttribute('href').includes(${JSON.stringify(fixture.chapterId)})`));
  await wait(() => contents.executeJavaScript(`!!document.querySelector('[data-study-next="${fixture.b}"]')`));
  await contents.executeJavaScript(`document.querySelector('[data-journal-block-id="kept"] button[aria-label="Edit block 1"]').click()`);
  await wait(() => contents.executeJavaScript(`!!document.querySelector('[contenteditable="true"]')`));
  await contents.executeJavaScript(`(() => { const editor = document.querySelector('[contenteditable="true"]'); editor.focus(); const range = document.createRange(); range.selectNodeContents(editor); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); })()`);
  contents.focus(); await contents.insertText('Updated notebook before Next');
  await contents.executeJavaScript(`document.querySelector('[data-study-next="${fixture.b}"]').click()`);
  await wait(() => contents.executeJavaScript(`location.pathname === '/study/${fixture.b}' && document.body.textContent.includes('Updated notebook before Next')`));
  if (!await contents.executeJavaScript(`!document.querySelector('[data-study-next]') && document.body.textContent.includes('Last material in this collection')`)) throw new Error('The last material must show the end of the sequence.');
  await writeFile('/tmp/leetanki-study-next.png', (await contents.capturePage()).toPNG());
  return { drag: true, noRemount: true, continue: true, savedChapter: true, next: true, notesFlushed: true, lastMaterial: true };
}

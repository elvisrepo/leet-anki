import { writeFile } from 'node:fs/promises';
export async function richTextMediaSmoke({ shell, appView, origin, fixture }) {
  shell.show(); shell.focus(); const contents = appView.webContents;
  const wait = async expression => { const end = Date.now() + 20000; while (Date.now() < end) { if (await contents.executeJavaScript(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Rich text did not settle: ${expression}`); };
  const click = label => contents.executeJavaScript(`document.querySelector(${JSON.stringify(`button[aria-label=${JSON.stringify(label)}]`)}).click()`);
  const firstEditor = "document.querySelector('[data-journal-block-id] .tiptap')";
  const key = async (keyCode, modifiers = []) => { await contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); await contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
  const cursor = async (start = false) => {
    contents.focus(); await contents.executeJavaScript(`(${firstEditor}).focus()`);
    await key(start ? 'Home' : 'End', ['control']);
    await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  };
  const imageData = `(() => { const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1sAAAAASUVORK5CYII='), char => char.charCodeAt(0)); const transfer = new DataTransfer(); transfer.items.add(new File([bytes], 'pixel.png', { type: 'image/png' })); return transfer; })()`;
  const state = await shell.webContents.executeJavaScript('window.desktop.state()');
  if (state.visible) await shell.webContents.executeJavaScript("window.desktop.command({ type: 'toggle' })");
  await contents.loadURL(`${origin}/study/${fixture}`); await wait("!!document.querySelector('[aria-label=\"Edit block 1\"]')");
  await click('Edit block 1'); await wait(`!!${firstEditor}`);
  let hold = true; const queued = [];
  contents.session.webRequest.onBeforeRequest({ urls: [`${origin}/*`] }, (details, callback) => { if (hold && details.method === 'POST') queued.push(callback); else callback({}); });
  try {
    await cursor(true); for (let step = 0; step < 7; step++) await key('Right');
    await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await contents.executeJavaScript(`(${firstEditor}).dispatchEvent(new ClipboardEvent('paste', { clipboardData: ${imageData}, bubbles: true, cancelable: true }))`);
    await wait("document.body.textContent.includes('Uploading 1 image')");
    await cursor(true); contents.focus(); await contents.insertText('Prefix ');
    await click('Finish editing block 1');
    await new Promise(resolve => setTimeout(resolve, 250));
    if (!await contents.executeJavaScript("!!document.querySelector('[data-block-mode=edit][aria-busy=true]')")) throw new Error('Save must wait for the upload.');
    hold = false; queued.splice(0).forEach(callback => callback({}));
    await wait("document.querySelectorAll('[data-block-mode=preview] img').length === 1");
  } finally { hold = false; queued.splice(0).forEach(callback => callback({})); contents.session.webRequest.onBeforeRequest(null); }
  if (!await contents.executeJavaScript("document.querySelectorAll('[data-journal-block-id]').length === 1")) throw new Error('Pasted image must stay inside the rich text block.');
  await contents.loadURL(`${origin}/study/${fixture}`);
  await wait("!!document.querySelector('[data-block-mode=preview] img')"); await click('Edit block 1'); await wait(`!!${firstEditor}`);
  await contents.executeJavaScript(`(() => { const editor = ${firstEditor}; const rect = editor.getBoundingClientRect(); editor.dispatchEvent(new DragEvent('drop', { dataTransfer: ${imageData}, clientX: rect.left + 12, clientY: rect.top + 15, bubbles: true, cancelable: true })); })()`);
  await wait(`(${firstEditor}).querySelectorAll('img[src^=\"/api/assets/\"]').length === 2`);
  await cursor(); contents.focus(); await key('Enter'); await contents.insertText('/code');
  await wait("!!document.querySelector('[aria-label=\"Insert content\"] [role=option]')"); await key('Enter');
  await wait("document.querySelectorAll('[data-journal-block-id]').length === 2");
  await cursor(); contents.focus(); await contents.insertText('/drawing');
  await wait("document.querySelector('[aria-label=\"Insert content\"]')?.textContent.includes('Drawing')"); await key('Enter');
  await wait("document.querySelectorAll('[data-journal-block-id]').length === 3");
  await click('Finish editing block 1');
  await wait("document.querySelectorAll('[data-block-mode=preview] img').length === 2");
  if (!await contents.executeJavaScript("document.querySelector('[data-journal-block-id]').textContent.includes('Prefix Before')")) throw new Error('Typing before the upload must not lose text: ' + await contents.executeJavaScript("document.querySelector('[data-journal-block-id]').textContent"));
  await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await writeFile('/tmp/leetanki-rich-text-media.png', (await contents.capturePage()).toPNG());
  return { paste: true, drop: true, noDuplicateBlock: true, saveWaits: true, mappedCursor: true, reopened: true, slashCode: true, slashDrawing: true };
}

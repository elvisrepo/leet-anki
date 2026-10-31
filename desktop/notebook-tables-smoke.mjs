import { writeFile } from 'node:fs/promises';

export async function notebookTablesSmoke({ shell, appView, origin, fixture }) {
  shell.show(); shell.focus(); const contents = appView.webContents;
  const wait = async expression => { const end = Date.now() + 15000; while (Date.now() < end) { if (await contents.executeJavaScript(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Tables did not settle: ${expression}`); };
  const click = label => contents.executeJavaScript(`document.querySelector(${JSON.stringify(`button[aria-label=${JSON.stringify(label)}]`)}).click()`);
  const select = selector => contents.executeJavaScript(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); document.querySelector('[contenteditable=true]').focus(); const range = document.createRange(); range.selectNodeContents(element); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); })()`);
  const key = async keyCode => { await contents.sendInputEvent({ type: 'keyDown', keyCode }); await contents.sendInputEvent({ type: 'keyUp', keyCode }); };
  const state = await shell.webContents.executeJavaScript('window.desktop.state()');
  if (state.visible) await shell.webContents.executeJavaScript("window.desktop.command({ type: 'toggle' })");
  await contents.loadURL(`${origin}/study/${fixture}`);
  await wait("!!document.querySelector('[aria-label=\"Edit block 1\"]')");
  await click('Edit block 1'); await wait("!!document.querySelector('[contenteditable=true]')");
  await select('[contenteditable] p'); await click('Checklist');
  await wait("!!document.querySelector('[contenteditable] input[type=checkbox]')");
  await contents.executeJavaScript("document.querySelector('[contenteditable] input[type=checkbox]').click()");
  await select('[contenteditable] li p');
  await contents.executeJavaScript("window.getSelection().collapseToEnd()"); contents.focus(); await key('Enter'); await key('Enter');
  await wait("!!document.querySelector('[contenteditable] > p')");
  await click('Table tools'); await click('Insert table');
  await wait("document.querySelectorAll('[contenteditable] tr').length === 3");
  const values = ['Approach', 'Time', 'Space', 'Brute force', 'O(n²)', 'O(1)', 'Hash map', 'O(n)', 'O(n)'];
  for (let i = 0; i < values.length; i++) {
    await select(`[contenteditable] tr:nth-child(${Math.floor(i / 3) + 1}) > :nth-child(${i % 3 + 1}) p`);
    contents.focus(); await contents.insertText(values[i]);
  }
  await click('Insert row below'); await wait("document.querySelectorAll('[contenteditable] tr').length === 4");
  await click('Insert column right'); await wait("document.querySelector('[contenteditable] tr').children.length === 4");
  await select('[contenteditable] tr:first-child > :first-child p'); await click('Delete row');
  await wait("document.querySelectorAll('[contenteditable] tr').length === 3");
  await select('[contenteditable] tr:first-child > :last-child p'); await click('Delete column');
  await wait("document.querySelector('[contenteditable] tr').children.length === 3");
  await click('Continue below table');
  await wait("document.querySelector('[contenteditable] > p:last-child') !== null");
  contents.focus(); await contents.insertText('More notes below the comparison.');
  await click('Finish editing block 1');
  await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await wait("!!document.querySelector('[data-block-mode=preview] table') && document.querySelector('[data-block-mode=preview] input[type=checkbox]')?.checked");
  await contents.loadURL(`${origin}/study/${fixture}`);
  await wait("document.querySelector('[data-block-mode=preview] table')?.textContent.includes('Hash map') && document.querySelector('[data-block-mode=preview] input[type=checkbox]')?.checked");
  await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await writeFile('/tmp/leetanki-notebook-tables.png', (await contents.capturePage()).toPNG());
  await click('Edit block 1');
  await wait("document.querySelector('[contenteditable] input[type=checkbox]')?.checked && document.querySelectorAll('[contenteditable] tr').length === 3");
  if (!await contents.executeJavaScript("document.querySelector('[contenteditable]').textContent.includes('More notes below the comparison.')")) throw new Error('Continue below must keep the new paragraph.');
  return { checklist: true, table: true, editRowsAndColumns: true, deletedHeaderSurvives: true, continueBelow: true, reopened: true };
}

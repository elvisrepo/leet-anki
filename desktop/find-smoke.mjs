import { writeFile } from 'node:fs/promises';

export async function findSmoke({ shell, activeContents, createTab, origin }) {
  const wait = async check => { const end = Date.now() + 10000; while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error('Find in page did not settle.'); };
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const contents = activeContents();
  await contents.loadURL(`${origin}/api/desktop/health?find-smoke=1`);
  await contents.executeJavaScript(`document.body.textContent = 'Quartz first. quartz second. QUARTZ third.'`);
  const initial = await shell.webContents.executeJavaScript(`window.desktop.state()`);
  contents.focus(); contents.sendInputEvent({ type: 'keyDown', keyCode: 'F', modifiers: ['control'] }); contents.sendInputEvent({ type: 'keyUp', keyCode: 'F', modifiers: ['control'] });
  await wait(() => shell.webContents.executeJavaScript(`!document.getElementById('find-form').hidden && document.activeElement === document.getElementById('find-text')`));
  await shell.webContents.executeJavaScript(`(() => { const input = document.getElementById('find-text'); input.value = 'quartz'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await wait(() => shell.webContents.executeJavaScript(`window.desktop.state().then(state => !state.find.searching && state.find.matches === 3)`));
  const first = await shell.webContents.executeJavaScript(`window.desktop.state()`);
  await shell.webContents.executeJavaScript(`document.getElementById('find-next').click()`);
  await wait(() => shell.webContents.executeJavaScript(`window.desktop.state().then(state => !state.find.searching && state.find.active !== ${first.find.active})`));
  await shell.webContents.executeJavaScript(`document.getElementById('find-previous').click()`);
  await wait(() => shell.webContents.executeJavaScript(`window.desktop.state().then(state => !state.find.searching && state.find.active === ${first.find.active})`));
  await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'find-query', tab: ${initial.active}, text: 'not-present-anywhere' })`);
  await wait(() => shell.webContents.executeJavaScript(`document.getElementById('find-count').textContent === 'No matches'`));
  const other = createTab(); await other.loaded;
  assert(!(await shell.webContents.executeJavaScript(`window.desktop.state()`)).find.open, 'A new tab must have independent find state.');
  await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'activate', id: ${initial.active} })`);
  await wait(() => shell.webContents.executeJavaScript(`document.getElementById('find-text').value === 'not-present-anywhere'`));
  await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'find-query', tab: ${initial.active}, text: 'quartz' })`);
  await wait(() => shell.webContents.executeJavaScript(`window.desktop.state().then(state => state.find.matches === 3 && !state.find.searching)`));
  await wait(() => shell.webContents.executeJavaScript(`document.getElementById('find-count').textContent.includes('/ 3')`));
  await writeFile('/tmp/leetanki-browser-find.png', (await shell.capturePage()).toPNG());
  await shell.webContents.executeJavaScript(`document.getElementById('find-text').focus()`);
  shell.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'ESCAPE' }); shell.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'ESCAPE' });
  await wait(() => shell.webContents.executeJavaScript(`document.getElementById('find-form').hidden`));
  const closed = await shell.webContents.executeJavaScript(`window.desktop.state()`);
  assert(closed.layout.browser.y === initial.layout.browser.y && !closed.find.open, 'Closing find must restore browser space.');
  await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'close', id: ${other.id} })`);
  return { keyboard: true, matches: true, nextPrevious: true, noMatches: true, perTab: true, escape: true };
}

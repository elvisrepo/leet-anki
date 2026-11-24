import { writeFile } from 'node:fs/promises';

export async function findSmoke({ shell, appContents, activeContents, createTab, origin }) {
  const wait = async (check, label = String(check)) => {
    const end = Date.now() + 10000;
    while (Date.now() < end) {
      if (await check()) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Find in page did not settle: ${label}`);
  };
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const key = (target, keyCode, modifiers = []) => {
    target.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    target.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  };
  const contents = activeContents();
  await contents.loadURL(`${origin}/api/desktop/health?find-smoke=1`);
  await contents.executeJavaScript(`document.body.textContent = 'Quartz first. quartz second. QUARTZ third.'`);
  const initial = await shell.webContents.executeJavaScript(`window.desktop.state()`);
  contents.focus(); key(contents, 'F', ['control']);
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

  await appContents.loadURL(`${origin}/focus`);
  await wait(() => appContents.executeJavaScript(`Boolean(document.querySelector('[data-focus-page]'))`));
  await appContents.executeJavaScript(`document.querySelector('[data-focus-page]').append('Sodalite first. sodalite second.')`);
  shell.show(); appContents.focus();
  await wait(() => appContents.executeJavaScript('document.hasFocus()'), 'workspace focus');
  key(appContents, 'F', ['control']);
  await wait(() => shell.webContents.executeJavaScript(`!document.getElementById('app-find-form').hidden && document.activeElement.id === 'app-find-text'`));
  await shell.webContents.executeJavaScript(`(() => { const input = document.getElementById('app-find-text'); input.value = 'sodalite'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await wait(() => shell.webContents.executeJavaScript(`window.desktop.state().then(state => !state.appFind.searching && state.appFind.matches === 2 && !state.find.open)`));
  const appOpen = await shell.webContents.executeJavaScript(`window.desktop.state()`);
  assert(appOpen.layout.app.y === closed.layout.app.y + 40, 'Workspace find should have space above the app.');
  key(shell.webContents, 'Escape');
  await wait(() => shell.webContents.executeJavaScript(`document.getElementById('app-find-form').hidden`));
  key(appContents, 'K', ['control']);
  await wait(() => appContents.executeJavaScript(`document.getElementById('global-search')?.open === true`));
  return { keyboard: true, matches: true, nextPrevious: true, noMatches: true, perTab: true, escape: true, workspace: true, globalSearch: true };
}

import { writeFile } from 'node:fs/promises';
import { MAX_TABS } from './policy.mjs';

export async function closedTabsSmoke({ shell, createTab, activeTab, origin }) {
  shell.show(); shell.focus();
  const state = () => shell.webContents.executeJavaScript(`window.desktop.state()`);
  let checkpoint = 0;
  const wait = async check => { const step = ++checkpoint, end = Date.now() + 10000; while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Reopen closed tab did not settle at check ${step}.`); };
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const close = id => shell.webContents.executeJavaScript(`window.desktop.command({ type: 'close', id: ${id} })`);
  const keyboard = () => { const contents = activeTab()?.view.webContents || shell.webContents; contents.focus(); contents.sendInputEvent({ type: 'keyDown', keyCode: 'T', modifiers: ['control', 'shift'] }); contents.sendInputEvent({ type: 'keyUp', keyCode: 'T', modifiers: ['control', 'shift'] }); };
  const firstUrl = `${origin}/api/desktop/health?reopen=first`, secondUrl = `${origin}/api/desktop/health?reopen=second`;
  const first = createTab(firstUrl), second = createTab(secondUrl); await Promise.all([first.loaded, second.loaded]);
  const firstContentsId = first.view.webContents.id;
  await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'tab-pin', id: ${second.id}, pinned: true })`);
  await close(first.id); await close(second.id);
  assert((await state()).closedTabCount === 2, 'Closing tabs must record metadata.');
  keyboard();
  await wait(async () => { const value = await state(); return value.tabs.length === 2 && value.tabs[0].url === secondUrl && value.tabs[0].pinned; });
  await activeTab().loaded;
  keyboard();
  await wait(async () => { const value = await state(); return value.tabs.length === 3 && value.tabs[2].url === firstUrl && !value.closedTabCount; });
  assert(activeTab().view.webContents.id !== firstContentsId, 'Reopening must create a fresh page, rather than retain a closed renderer.');
  const restored = activeTab(); await restored.loaded; await close(restored.id);
  const filling = [];
  while ((await state()).tabs.length < MAX_TABS) filling.push(createTab(`${origin}/api/desktop/health?fill=${filling.length}`));
  await Promise.all(filling.map(tab => tab.loaded));
  const before = await state();
  await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'tab-reopen' })`);
  const full = await state(); assert(full.tabs.length === MAX_TABS && full.closedTabCount === before.closedTabCount, 'A full strip must retain the closed tab entry.');
  const last = full.tabs.at(-1).url;
  for (const tab of full.tabs) await close(tab.id);
  assert(!(await state()).visible, 'Closing all browser tabs must hide the pane.');
  keyboard();
  await wait(async () => { const value = await state(); return value.visible && value.tabs.length === 1 && value.tabs[0].url === last; });
  await wait(() => shell.webContents.executeJavaScript(`!document.getElementById('reopen-tab').disabled`));
  await writeFile('/tmp/leetanki-reopen-tabs.png', (await shell.capturePage()).toPNG());
  return { keyboard: true, reverseOrder: true, pinRestored: true, positionRestored: true, capacityPreserved: true, hiddenPaneRecovery: true };
}

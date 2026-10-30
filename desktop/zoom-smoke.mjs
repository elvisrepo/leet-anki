import { createServer } from 'node:http';
import { writeFile } from 'node:fs/promises';

export async function zoomSmoke({ shell, appView, activeContents, createTab, origin }) {
  const wait = async check => { const end = Date.now() + 10000; while (Date.now() < end) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error('Site zoom did not settle.'); };
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const contents = activeContents(), appFactor = appView.webContents.getZoomFactor();
  assert(contents.getZoomMode() === 'isolated', 'Browser zoom must be explicitly controlled per view.');
  await contents.loadURL(`${origin}/api/desktop/health?zoom=1`);
  await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'zoom-change', action: 'reset' })`);
  const key = async code => { contents.focus(); contents.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers: ['control'] }); contents.sendInputEvent({ type: 'keyUp', keyCode: code, modifiers: ['control'] }); };
  await key('+'); await wait(() => Math.abs(contents.getZoomFactor() - 1.1) < 0.001);
  await key('+'); await wait(() => Math.abs(contents.getZoomFactor() - 1.25) < 0.001);
  const first = await shell.webContents.executeJavaScript(`window.desktop.state()`);
  const second = createTab(`${origin}/api/desktop/health?zoom=2`); await second.loaded;
  await wait(() => Math.abs(second.view.webContents.getZoomFactor() - 1.25) < 0.001);
  const server = createServer((_request, response) => { response.writeHead(200, { 'Content-Type': 'text/html' }); response.end('<!doctype html><title>Other site</title><p>Other site</p>'); });
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await second.view.webContents.loadURL(`http://127.0.0.1:${port}/`);
    await wait(() => Math.abs(second.view.webContents.getZoomFactor() - 1) < 0.001);
    await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'activate', id: ${first.active} })`);
    await key('-'); await wait(() => Math.abs(contents.getZoomFactor() - 1.1) < 0.001);
    await key('0'); await wait(() => Math.abs(contents.getZoomFactor() - 1) < 0.001);
    // Check shortcuts while the shell's address field is focused too.
    await shell.webContents.executeJavaScript(`document.getElementById('address').focus()`);
    shell.webContents.sendInputEvent({ type: 'keyDown', keyCode: '+', modifiers: ['control'] }); shell.webContents.sendInputEvent({ type: 'keyUp', keyCode: '+', modifiers: ['control'] });
    await wait(() => Math.abs(contents.getZoomFactor() - 1.1) < 0.001);
    assert(shell.webContents.getZoomFactor() === 1 && appView.webContents.getZoomFactor() === appFactor, 'Browser zoom must not scale the shell or app.');
    await wait(() => shell.webContents.executeJavaScript(`document.getElementById('site-zoom').textContent === '110%'`));
    await writeFile('/tmp/leetanki-site-zoom.png', (await shell.capturePage()).toPNG());
    await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'zoom-change', action: 'reset' })`);
    await shell.webContents.executeJavaScript(`window.desktop.command({ type: 'close', id: ${second.id} })`);
  } finally { await new Promise(resolve => server.close(resolve)); }
  return { keyboard: true, reset: true, sameSiteTabs: true, otherSites: true, appUnchanged: true, shellUnchanged: true };
}

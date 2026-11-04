import { BrowserWindow, shell } from 'electron';
export async function googleEditorSmoke({ win, appView, tabs, active, origin, fixture }) {
  const browserSession = tabs.get(active()).view.webContents.session;
  const js = expression => appView.webContents.executeJavaScript(expression, true);
  const wait = async (condition, label) => { const end = Date.now() + 15000; while (Date.now() < end) { if (await condition()) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error(`Google editing: ${label}`); };
  const assert = (condition, label) => { if (!condition) throw new Error(`Google editing: ${label}`); };
  const click = () => js("[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Edit in browser pane').click()");
  // Serve controlled documents at their real origins; no Google account or real document is used.
  await browserSession.protocol.handle('https', () => new Response('<!doctype html><title>Google editor fixture</title><input aria-label="Document text" value="Original content">', { headers: { 'content-type': 'text/html' } }));
  await appView.webContents.session.protocol.handle('https', () => new Response('<!doctype html><title>Published preview</title><p>Read-only fixture</p>', { headers: { 'content-type': 'text/html' } }));
  const originalExternal = shell.openExternal, externalUrls = [];
  shell.openExternal = async url => { externalUrls.push(url); };
  try {
    // Reproduce the reported case: eight existing tabs must not prevent editing.
    while (tabs.size < 8) await win.webContents.executeJavaScript("window.desktop.command({ type: 'new' })");
    for (const source of fixture.google) {
      await appView.webContents.loadURL(`${origin}/study/${source.id}`);
      await wait(() => js("[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Edit in browser pane')"), 'edit button should appear');
      const count = tabs.size, windows = BrowserWindow.getAllWindows().length;
      await click();
      await wait(() => tabs.get(active())?.url === source.url && tabs.get(active()).view.getVisible(), 'original editor should open inside the browser pane');
      const tab = tabs.get(active()); await tab.loaded;
      const activeBeforeExternal = active(); externalUrls.length = 0;
      await js("[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Open in default browser ↗').click()");
      await wait(() => externalUrls.at(-1) === source.url, 'secondary action should open this document in the system browser');
      assert(tabs.size === count + 1 && active() === activeBeforeExternal, 'opening in the system browser must not open or select app browser tabs');
      assert(tabs.size === count + 1 && BrowserWindow.getAllWindows().length === windows, 'opening the editor should create one browser tab and no popup window');
      const id = tab.view.webContents.id;
      await tab.view.webContents.executeJavaScript("window.__googleDraft = 'unsaved edits'; document.querySelector('input').value = 'My edits';");
      await click();
      await wait(() => js("![...document.querySelectorAll('button')].some(button => button.textContent === 'Opening…')"), 'repeat edit action should finish');
      assert(tabs.size === count + 1 && tabs.get(active()).view.webContents.id === id, 'repeat action should select the existing editor tab');
      assert(await tab.view.webContents.executeJavaScript("window.__googleDraft === 'unsaved edits' && document.querySelector('input').value === 'My edits'"), 'reusing the editor must preserve unsaved content');
      await js("[...document.querySelectorAll('.dv-tab')].find(node => node.textContent.trim() === 'Browser')?.querySelector('[aria-label=\"Close tab\"]')?.click()");
      await wait(() => !tab.view.getVisible(), 'closing Browser pane should hide the editor');
      await click();
      await wait(() => tabs.get(active())?.id === tab.id && tab.view.getVisible(), 'edit button should reopen and activate the browser pane');
      assert(await tab.view.webContents.executeJavaScript("window.__googleDraft === 'unsaved edits'"), 'reopening should preserve editor state');
      await tab.view.webContents.loadURL(source.url.replace(/\/edit(?=#|$)/, '/preview'));
      await wait(() => tab.url.includes('/preview'), 'preview navigation should settle');
      await click();
      try { await wait(() => tab.url === source.url, 'an existing preview tab should switch to the editing interface'); }
      catch (error) { throw new Error(`${error.message}: expected ${source.url}; tab ${tab.url}; actual ${tab.view.webContents.getURL()}; active ${tabs.get(active())?.url}; alert ${await js("document.querySelector('[role=alert]')?.textContent")}`); }
      assert(tabs.size === count + 1 && tabs.get(active()).id === tab.id, 'switching a preview to editing should reuse its tab');
    }
    const rejected = await js("window.workspaceBrowser.openGoogleEditor('https://example.com/').then(result => !result.ok, () => true)");
    assert(rejected, 'the native Google editor bridge should reject unrelated URLs');
  } finally {
    shell.openExternal = originalExternal;
    await browserSession.protocol.unhandle('https'); await appView.webContents.session.protocol.unhandle('https');
  }
}

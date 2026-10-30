import { BrowserWindow } from 'electron';
import { writeFile } from 'node:fs/promises';

/** Exercises only a local draft in the disposable smoke profile; never submits it. */
export async function captureSmoke(shell, appSession, captures) {
  let checkpoint = 0;
  const wait = async check => { const step = ++checkpoint, deadline = Date.now() + 15000; while (Date.now() < deadline) { if (await check()) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Quick capture did not settle at check ${step}.`); };
  await shell.webContents.executeJavaScript(`document.getElementById('quick-capture').click()`);
  let window;
  await wait(() => { window = BrowserWindow.getAllWindows().find(item => item.getTitle().includes('Quick capture')); return window?.webContents.getURL().endsWith('/capture'); });
  const contents = window.webContents, prefs = contents.getLastWebPreferences();
  if (!prefs.sandbox || prefs.nodeIntegration || prefs.preload || contents.session !== appSession) throw new Error('Capture must use the local app session without Node or a preload.');
  await wait(() => contents.executeJavaScript(`!!document.querySelector('textarea') && !document.querySelector('fieldset').disabled`));
  await contents.executeJavaScript(`document.querySelector('textarea').focus(); document.querySelector('textarea').select()`);
  await contents.insertText('A draft that stays local.');
  await contents.executeJavaScript(`(() => { const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 80; const context = canvas.getContext('2d'); context.fillStyle = '#292441'; context.fillRect(0, 0, 320, 80); context.fillStyle = '#ddd6ff'; context.font = '16px sans-serif'; context.fillText('Pasted screenshot', 20, 46); const bytes = Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0)); const data = new DataTransfer(); data.items.add(new File([bytes], 'smoke.png', { type: 'image/png' })); document.querySelector('form').dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData: data })); })()`);
  await wait(() => contents.executeJavaScript(`!!document.querySelector('img[alt="Screenshot to capture"]')?.src.startsWith('blob:')`));
  // Wait for IndexedDB's commit before simulating a reload.
  await wait(() => contents.executeJavaScript(`new Promise(resolve => { const request = indexedDB.open('keyval-store'); request.onsuccess = () => { const database = request.result; const value = database.transaction('keyval', 'readonly').objectStore('keyval').get('leetanki:quick-capture:v1'); value.onsuccess = () => { resolve(value.result?.text === 'A draft that stays local.' && value.result?.image instanceof File); database.close(); }; }; request.onerror = () => resolve(false); })`));
  contents.reload();
  await wait(() => contents.executeJavaScript(`document.querySelector('textarea')?.value === 'A draft that stays local.' && !!document.querySelector('img')?.src.startsWith('blob:')`));
  await Promise.all([
    captures.selection({ text: 'A selected passage', url: 'https://example.com/reading#section', title: 'Reading source' }),
    captures.selection({ text: 'Another selected passage', url: 'https://example.com/another', title: 'Another source' }),
  ]);
  await wait(() => contents.executeJavaScript(`(() => { const value = document.querySelector('textarea')?.value || ''; return value.startsWith('A draft that stays local.') && value.includes('A selected passage') && value.includes('https://example.com/reading#section') && value.includes('Another selected passage') && !!document.querySelector('img'); })()`));
  await writeFile('/tmp/leetanki-quick-capture.png', (await contents.capturePage()).toPNG());
  window.close();
  if (window.isDestroyed() || window.isVisible()) throw new Error('Closing capture must hide and preserve the draft.');
  await shell.webContents.executeJavaScript(`document.getElementById('quick-capture').click()`);
  await wait(() => window.isVisible());
  window.hide();
  return { isolated: true, pasteImage: true, draftRecovery: true, closeAndReopen: true, selectedText: true, preservesDraft: true };
}

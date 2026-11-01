import { writeFile } from 'node:fs/promises';
export async function pdfWorkspaceSmoke({ shell, appView, origin, fixture }) {
  shell.setMinimumSize(0, 0); shell.setSize(1600, 1000); shell.show(); shell.focus(); const contents = appView.webContents;
  contents.on('console-message', event => { if (event.level === 'error') console.log('PDF_RENDERER_ERROR', event.message); });
  const wait = async expression => { const end = Date.now() + 20000; while (Date.now() < end) { if (await contents.executeJavaScript(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } await writeFile('/tmp/leetanki-pdf-failed.png', (await contents.capturePage()).toPNG()); console.log('PDF_DOM', await contents.executeJavaScript("(() => { const el = document.querySelector('[data-testid=study-pdf-reader]'); return el?.outerHTML.slice(0,4000); })()")); throw new Error(`PDF workspace did not settle: ${expression}`); };
  const click = selector => contents.executeJavaScript(`document.querySelector(${JSON.stringify(selector)}).click()`);
  if ((await shell.webContents.executeJavaScript('window.desktop.state()')).visible) await shell.webContents.executeJavaScript("window.desktop.command({ type: 'toggle' })");
  await contents.loadURL(`${origin}/study/${fixture.pdf}?unit=${fixture.chapter}&page=1`);
  await wait("!!document.querySelector('[data-pdf-workspace]') && !!document.querySelector('[data-testid=study-notes]')");
  // EmbedPDF renders page images inside its shadow tree. Check actual rendered PDF pixels.
  await wait("(() => { const visit = root => !!root && [...root.querySelectorAll('*')].some(node => (node.tagName === 'CANVAS' && node.width > 100 || node.tagName === 'IMG' && node.naturalWidth > 100) || node.shadowRoot && visit(node.shadowRoot)); return visit(document.querySelector('[data-testid=study-pdf-reader]')); })()");
  await click('#pdf-notebook-notes-tab');
  await wait("!!document.querySelector('[aria-label=\"Write a note about this page\"]:not(:disabled)')");
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Write a note about this page\"]').focus()"); contents.focus(); await contents.insertText('Replication protects against a single machine failure.');
  await contents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter', modifiers: ['control'] }); await contents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter', modifiers: ['control'] });
  await wait("document.querySelectorAll('[data-pdf-note]').length === 2 && document.querySelector('[aria-label=\"Write a note about this page\"]').value === ''");
  await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await writeFile('/tmp/leetanki-pdf-workspace.png', (await contents.capturePage()).toPNG());
  await click('#pdf-notebook-blocks-tab');
  await wait("document.querySelector('#pdf-notebook-blocks-panel').hidden === false && document.querySelectorAll('[data-journal-block-id]').length === 3");
  await click('#pdf-notebook-cards-tab');
  await wait("!document.querySelector('#pdf-notebook-cards-panel').hidden");
  await click('#pdf-notebook-notes-tab');
  await click('[aria-label="Hide materials"]'); await click('[aria-label="Hide notebook"]');
  await wait("!document.querySelector('[aria-label=\"Study contents\"]') && document.querySelector('[aria-label=\"Study block notes\"]').style.display === 'none'");
  await click('[aria-label="Show notebook"]'); await click('[aria-label="Show materials"]');
  // Completing a chapter must save before taking the reader to the next page/chapter.
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Mark done & next').click()");
  await wait(`location.search.includes('unit=${fixture.next}') && document.querySelector('[aria-label="Study source"]').textContent.includes('p.2')`);
  // Unsubmitted quick-note text survives navigation/reload in this browser.
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Write a note about this page\"]').focus()"); await contents.insertText('Unsubmitted quick note');
  await contents.reload();
  await wait("document.querySelector('[aria-label=\"Write a note about this page\"]')?.value === 'Unsubmitted quick note'");
  shell.setSize(480, 1000); await wait('window.innerWidth <= 480');
  await wait("(() => { const visit = root => !!root && [...root.querySelectorAll('*')].some(node => node.tagName === 'IMG' && node.naturalWidth > 100 || node.shadowRoot && visit(node.shadowRoot)); return visit(document.querySelector('[data-testid=study-pdf-reader]')); })()");
  await contents.executeJavaScript('window.scrollTo(0, 0); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  if (!await contents.executeJavaScript('document.documentElement.scrollWidth <= window.innerWidth + 1')) throw new Error('PDF workspace overflows on mobile.');
  await writeFile('/tmp/leetanki-pdf-workspace-mobile.png', (await contents.capturePage()).toPNG());
  return { realPdf: true, sharedNotes: true, quickSave: true, notebookTabs: true, paneVisibility: true, completeNext: true, draftRecovery: true, mobile: true };
}

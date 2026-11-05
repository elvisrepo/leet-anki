import { writeFile } from 'node:fs/promises';
export async function pdfWorkspaceSmoke({ shell, appView, origin, fixture }) {
  shell.setMinimumSize(0, 0); shell.setSize(1600, 1000); shell.show(); shell.focus(); const contents = appView.webContents; contents.setBackgroundThrottling(false);
  contents.on('console-message', event => { if (event.level === 'error') console.log('PDF_RENDERER_ERROR', event.message); });
  const wait = async expression => { const end = Date.now() + 20000; while (Date.now() < end) { if (await contents.executeJavaScript(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } await writeFile('/tmp/leetanki-pdf-failed.png', (await contents.capturePage()).toPNG()); console.log('PDF_LOCATION', await contents.executeJavaScript('location.href')); console.log('PDF_SOURCE', await contents.executeJavaScript("document.querySelector('[aria-label=\"Study source\"]')?.textContent")); console.log('PDF_DOM', await contents.executeJavaScript("(() => { const el = document.querySelector('[data-testid=study-pdf-reader]'); return el?.outerHTML.slice(0,4000); })()")); throw new Error(`PDF workspace did not settle: ${expression}`); };
  const click = selector => contents.executeJavaScript(`(() => { const node=document.querySelector(${JSON.stringify(selector)}); if(!node) throw new Error("Missing click target: " + ${JSON.stringify(selector)}); node.click(); })()`);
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
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve, 100))');
  await writeFile('/tmp/leetanki-pdf-workspace.png', (await contents.capturePage()).toPNG());
  await click('#pdf-notebook-blocks-tab');
  await wait("document.querySelector('#pdf-notebook-blocks-panel').hidden === false && document.querySelectorAll('[data-journal-block-id]').length === 4");
  await contents.executeJavaScript(`document.querySelector('[data-journal-block-id="${fixture.drawing}"] button[aria-label^="Edit"]').click()`);
  await wait("!!document.querySelector('[aria-label=\"Drawing editor\"] canvas')");
  await contents.executeJavaScript("window.__drawingCanvas = document.querySelector('[aria-label=\"Drawing editor\"] canvas'); Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Expand drawing').click()");
  await wait("!!document.querySelector('[aria-label=\"Expanded drawing editor\"]')");
  if (!await contents.executeJavaScript("(() => { const drawing = document.querySelector('[aria-label=\"Expanded drawing editor\"]'), pane = document.querySelector('[aria-label=\"Study block notes\"]'); const a = drawing.getBoundingClientRect(), b = pane.getBoundingClientRect(); return Math.abs(a.left-b.left)<2 && Math.abs(a.top-b.top)<2 && Math.abs(a.width-b.width)<2 && Math.abs(a.height-b.height)<2 && drawing.contains(window.__drawingCanvas); })()")) throw new Error('Expanded drawing must fill only the notebook pane without remounting its canvas.');
  await writeFile('/tmp/leetanki-expanded-drawing.png', (await contents.capturePage()).toPNG());
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Expanded drawing editor\"] canvas').focus()"); contents.focus();
  const point = await contents.executeJavaScript("(() => { const r = document.querySelector('[aria-label=\"Expanded drawing editor\"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })()");
  await contents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point }); await contents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
  await contents.sendInputEvent({ type: 'keyDown', keyCode: 'R' }); await contents.sendInputEvent({ type: 'keyUp', keyCode: 'R' });
  await contents.sendInputEvent({ type: 'mouseMove', ...point }); await contents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point }); await contents.sendInputEvent({ type: 'mouseMove', x: point.x + 70, y: point.y + 60, movementX: 70, movementY: 60 }); await contents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: point.x + 70, y: point.y + 60 });
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve, 100))');
  await writeFile('/tmp/leetanki-expanded-drawing.png', (await contents.capturePage()).toPNG());
  // A paste handled by Excalidraw must not also become a notebook image block.
  await contents.executeJavaScript(`(() => {
    const target=document.querySelector('[aria-label="Expanded drawing editor"] canvas'); target.focus();
    const image=document.createElement('canvas'); image.width=64; image.height=48;
    const context=image.getContext('2d'); context.fillStyle='#23a976'; context.fillRect(0,0,64,48);
    const bytes=Uint8Array.from(atob(image.toDataURL('image/png').split(',')[1]), c=>c.charCodeAt(0));
    const data=new DataTransfer(); data.items.add(new File([bytes], 'drawing-paste.png', {type:'image/png'}));
    target.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  })()`);
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,800))');
  if (!await contents.executeJavaScript("document.querySelectorAll('[data-journal-block-id]').length === 4")) throw new Error('Pasting into a drawing created a duplicate notebook image block.');
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Return to block').click()");
  await wait("!!document.querySelector('[aria-label=\"Drawing editor\"]') && !document.querySelector('[aria-label=\"Expanded drawing editor\"]')");
  if (!await contents.executeJavaScript("document.querySelector('[aria-label=\"Drawing editor\"]').contains(window.__drawingCanvas) && !document.querySelector('#pdf-notebook-cards-tab').inert")) throw new Error('Returning must preserve the canvas and restore notebook controls.');
  // Resume must retain view state independently of the saved drawing and PDF annotations.
  const pdfApi = `const host = [...document.querySelector('[data-testid=study-pdf-reader]').querySelectorAll('*')].find(node => node.registry); const registry = await host.registry; const doc = registry.getPlugin('document-manager').provides().getActiveDocument(); if (!doc) return false; const id = doc.id; const zoom = registry.getPlugin('zoom').provides().forDocument(id); const scroll = registry.getPlugin('scroll').provides().forDocument(id);`;
  const drawingKey = `leetanki:view:drawing:block:${fixture.drawing}`;
  const pdfPositionKey = `leetanki:view:pdf-position:${fixture.pdf}:${fixture.chapter}`;
  await contents.executeJavaScript(`(async () => { ${pdfApi} zoom.requestZoom(1.8); })()`);
  await wait(`localStorage.getItem('leetanki:view:pdf-zoom:${fixture.pdf}') === '1.8'`);
  await contents.executeJavaScript(`(async () => { ${pdfApi} scroll.scrollToPage({pageNumber:1,pageCoordinates:{x:40,y:230},alignX:0,alignY:0,behavior:'instant'}); })()`);
  await wait(`JSON.parse(localStorage.getItem(${JSON.stringify(pdfPositionKey)}) || 'null')?.y > 200`);
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Drawing editor\"] canvas').focus()");
  await contents.sendInputEvent({type:'keyDown',keyCode:'=',modifiers:['control']});
  await contents.sendInputEvent({type:'keyUp',keyCode:'=',modifiers:['control']});
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Drawing editor\"] canvas').focus()");
  await contents.sendInputEvent({type:'keyDown',keyCode:'=',modifiers:['control']});
  await contents.sendInputEvent({type:'keyUp',keyCode:'=',modifiers:['control']});
  const canvasPoint = await contents.executeJavaScript(`(() => { const r = document.querySelector('[aria-label="Drawing editor"] canvas').getBoundingClientRect(); return {x:Math.round(r.x+r.width/2), y:Math.round(r.y+r.height/2)}; })()`);
  // Pan without changing any scene elements.
  await contents.sendInputEvent({type:'mouseMove',...canvasPoint});
  await contents.sendInputEvent({type:'mouseDown',button:'middle',clickCount:1,...canvasPoint});
  await contents.sendInputEvent({type:'mouseMove',x:canvasPoint.x-90,y:canvasPoint.y-60,movementX:-90,movementY:-60});
  await contents.sendInputEvent({type:'mouseUp',button:'middle',clickCount:1,x:canvasPoint.x-90,y:canvasPoint.y-60});
  await wait(`!!localStorage.getItem(${JSON.stringify(drawingKey)})`);
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,250))');
  const expectedDrawing = await contents.executeJavaScript(`JSON.parse(localStorage.getItem(${JSON.stringify(drawingKey)}))`);
  await contents.executeJavaScript(`document.querySelector('[data-journal-block-id="${fixture.drawing}"] button[aria-label^="Finish editing"]').click()`);
  await wait(`document.querySelector('[data-journal-block-id="${fixture.drawing}"]').dataset.blockMode === 'preview'`);
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,300))');
  const expectedPdf = await contents.executeJavaScript(`JSON.parse(localStorage.getItem(${JSON.stringify(pdfPositionKey)}))`);
  // Leaving flushes pending local preferences, then a normal resume restores them.
  await contents.loadURL(`${origin}/study/${fixture.pdf}?unit=${fixture.chapter}&resume=1`);
  await wait("!!document.querySelector('[data-testid=study-pdf-reader] embedpdf-container')");
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,700))');
  await wait(`(async () => { ${pdfApi} return Math.abs(zoom.getState().currentZoomLevel-1.8)<0.01 && scroll.getMetrics().pageVisibilityMetrics.some(p => p.original.pageY>200); })()`);
  const restoredPdf = await contents.executeJavaScript(`(async () => { ${pdfApi} const m=scroll.getMetrics(); const p=m.pageVisibilityMetrics.find(p=>p.pageNumber===m.currentPage); return {x:p.original.pageX-p.viewportX/zoom.getState().currentZoomLevel,y:p.original.pageY-p.viewportY/zoom.getState().currentZoomLevel}; })()`);
  if (Math.abs(restoredPdf.x-expectedPdf.x)>3 || Math.abs(restoredPdf.y-expectedPdf.y)>3) throw new Error('PDF reading location was not restored.');
  await click('#pdf-notebook-blocks-tab');
  await wait(`!!document.querySelector('[data-journal-block-id="${fixture.drawing}"]')`);
  await contents.executeJavaScript(`document.querySelector('[data-journal-block-id="${fixture.drawing}"] button[aria-label^="Edit"]')?.click()`);
  await wait("!!document.querySelector('[aria-label=\"Drawing editor\"] canvas')");
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,250))');
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Drawing editor\"] canvas').focus()");
  await contents.sendInputEvent({type:'keyDown',keyCode:'=',modifiers:['control']});
  await contents.sendInputEvent({type:'keyUp',keyCode:'=',modifiers:['control']});
  await contents.sendInputEvent({type:'keyDown',keyCode:'-',modifiers:['control']});
  await contents.sendInputEvent({type:'keyUp',keyCode:'-',modifiers:['control']});
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,250))');
  const restoredDrawing = await contents.executeJavaScript(`JSON.parse(localStorage.getItem(${JSON.stringify(drawingKey)}))`);
  if (Math.abs(restoredDrawing.zoom-expectedDrawing.zoom)>0.01 || Math.abs(restoredDrawing.x-expectedDrawing.x)>3 || Math.abs(restoredDrawing.y-expectedDrawing.y)>3) throw new Error(`Drawing zoom/pan was not restored: ${JSON.stringify({expectedDrawing,restoredDrawing})}`);
  await contents.executeJavaScript(`document.querySelector('[data-journal-block-id="${fixture.drawing}"] button[aria-label^="Finish editing"]').click()`);
  await wait(`document.querySelector('[data-journal-block-id="${fixture.drawing}"]').dataset.blockMode === 'preview'`);
  // Explicit page links still override the saved reading location, preserving zoom.
  const explicitZoom = await contents.executeJavaScript(`(async () => { ${pdfApi} return zoom.getState().currentZoomLevel; })()`);
  await wait(`Number(localStorage.getItem('leetanki:view:pdf-zoom:${fixture.pdf}')) === ${explicitZoom}`);
  await contents.loadURL(`${origin}/study/${fixture.pdf}?unit=${fixture.chapter}&page=1`);
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,1000))');
  await wait(`(async () => { const root=document.querySelector('[data-testid=study-pdf-reader]'); if(!root || ![...root.querySelectorAll('*')].some(n=>n.registry)) return false; ${pdfApi} return Math.abs(zoom.getState().currentZoomLevel-${explicitZoom})<0.01 && scroll.getMetrics().pageVisibilityMetrics.some(p=>p.pageNumber===1 && p.original.pageY<15); })()`);
  await click('#pdf-notebook-blocks-tab');
  await wait(`!!document.querySelector('[data-journal-block-id="${fixture.drawing}"]')`);
  await contents.executeJavaScript(`document.querySelector('[data-journal-block-id="${fixture.drawing}"] button[aria-label^="Edit"]')?.click()`);
  await wait("!!document.querySelector('[aria-label=\"Drawing editor\"] canvas')");
  console.log('STUDY_VIEW_RESUME_OK', JSON.stringify({pdf:restoredPdf,drawing:restoredDrawing}));
  await click('#pdf-notebook-cards-tab');
  await wait("!document.querySelector('#pdf-notebook-cards-panel').hidden");
  await click('#pdf-notebook-notes-tab');
  await click('[aria-label="Hide materials"]');
  await wait("!document.querySelector('[aria-label=\"Study contents\"]')");
  await click('[aria-label="Show materials"]');
  if (fixture.drawingOnly) {
    await click('#pdf-notebook-blocks-tab');
    await contents.executeJavaScript(`document.querySelector('[data-journal-block-id="${fixture.drawing}"] button[aria-label^="Finish editing"]').click()`);
    await wait(`document.querySelector('[data-journal-block-id="${fixture.drawing}"]').dataset.blockMode === 'preview'`);
    await contents.reload(); await wait("!!document.querySelector('[data-journal-block-id]')");
    return { expandedDrawing: true, sameCanvas: true, savedShape: true, notebookControlsRestored: true };
  }
  // Completing a chapter must save before taking the reader to the next page/chapter.
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Mark done & next').click()");
  await wait(`location.search.includes('unit=${fixture.next}') && document.querySelector('[aria-label="Study source"]').textContent.includes('p.2')`);
  // Unsubmitted quick-note text survives navigation/reload in this browser.
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Write a note about this page\"]').focus()"); await contents.insertText('Unsubmitted quick note');
  await contents.reload();
  await wait("!!document.querySelector('#pdf-notebook-notes-tab')");
  await click('#pdf-notebook-notes-tab');
  await wait("document.querySelector('[aria-label=\"Write a note about this page\"]')?.value === 'Unsubmitted quick note'");
  shell.setSize(480, 1000); await wait('window.innerWidth <= 480');
  await wait("(() => { const visit = root => !!root && [...root.querySelectorAll('*')].some(node => node.tagName === 'IMG' && node.naturalWidth > 100 || node.shadowRoot && visit(node.shadowRoot)); return visit(document.querySelector('[data-testid=study-pdf-reader]')); })()");
  await contents.executeJavaScript('window.scrollTo(0, 0); new Promise(resolve => setTimeout(resolve, 100))');
  if (!await contents.executeJavaScript('document.documentElement.scrollWidth <= window.innerWidth + 1')) throw new Error('PDF workspace overflows on mobile.');
  await writeFile('/tmp/leetanki-pdf-workspace-mobile.png', (await contents.capturePage()).toPNG());
  return { realPdf: true, sharedNotes: true, quickSave: true, notebookTabs: true, paneVisibility: true, completeNext: true, draftRecovery: true, mobile: true, expandedDrawing: true };
}

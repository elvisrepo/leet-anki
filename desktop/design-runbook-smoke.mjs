import { writeFile } from 'node:fs/promises';

/** Exercise the actual framework pane against a disposable design problem. */
export async function designRunbookSmoke({ shell, appView, origin }) {
  shell.setSize(1600, 1050); shell.show(); shell.focus();
  const contents = appView.webContents; contents.setBackgroundThrottling(false);
  contents.on('console-message',event=>{if(event.level==='error')console.log('DESIGN_RENDERER_ERROR',event.message);});
  const wait = async expression => { const end = Date.now() + 15000; while (Date.now() < end) { if (await contents.executeJavaScript(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Runbook UI did not settle: ${expression}`); };
  const state = await shell.webContents.executeJavaScript('window.desktop.state()');
  if (state.visible) await shell.webContents.executeJavaScript("window.desktop.command({ type: 'toggle' })");
  await contents.loadURL(`${origin}/problems/runbook-smoke/design`);
  await wait("!!Array.from(document.querySelectorAll('.dv-tab')).find(node => node.textContent.trim() === 'Framework')");
  await contents.executeJavaScript("Array.from(document.querySelectorAll('.dv-tab')).find(node => node.textContent.trim() === 'Framework').click()");
  await wait("!!document.getElementById('runbook-panel-run')");
  await contents.executeJavaScript("document.querySelector('#runbook-phase-requirements input[type=checkbox]').click()");
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Start phase').click()");
  await wait("Array.from(document.querySelectorAll('button')).some(node => node.textContent.trim() === 'Pause')");
  await new Promise(resolve => setTimeout(resolve, 1200));
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Pause').click()");
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,100))');
  await writeFile('/tmp/leetanki-design-runbook.png', (await contents.capturePage()).toPNG());
  await contents.executeJavaScript("document.getElementById('runbook-tab-playbook').click()");
  await wait("document.getElementById('runbook-panel-playbook')?.textContent.includes('Trade-off sentence')");
  await contents.executeJavaScript("document.getElementById('runbook-tab-scale').click()");
  await wait("!!document.querySelector('[aria-label=\"Scale estimates\"]')");
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,100))');
  await writeFile('/tmp/leetanki-design-scale.png', (await contents.capturePage()).toPNG());
  await contents.executeJavaScript("document.getElementById('runbook-tab-run').click()");
  await wait("document.querySelector('#runbook-phase-requirements input').checked");
  for (let i = 0; i < 8; i++) {
    await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Complete & next →').click()");
    await wait(`!!document.querySelector('#runbook-panel-run > ol > li:nth-child(${i + 2}) button[aria-expanded=true]')`);
  }
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Finish session').click()");
  await wait("document.body.textContent.includes('9/9 phases')");
  await wait("!!document.querySelector('[data-workspace-pane=board] canvas')");
  await contents.executeJavaScript("window.__designCanvas=document.querySelector('[data-workspace-pane=board] canvas')");
  const move = await contents.executeJavaScript(`(() => {
    const tab=[...document.querySelectorAll('.dv-tab')].find(node=>node.textContent.trim()==='Framework').getBoundingClientRect();
    const target=document.querySelector('[data-workspace-pane=board]').getBoundingClientRect();
    return {x:Math.round(tab.x+35),y:Math.round(tab.y+16),tx:Math.round(target.x+target.width/2),ty:Math.round(target.bottom-25)};
  })()`);
  await contents.sendInputEvent({type:'mouseMove',x:move.x,y:move.y});
  await contents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:move.x,y:move.y});
  for(let i=1;i<=20;i++) { await contents.sendInputEvent({type:'mouseMove',button:'left',movementX:1,movementY:1,x:Math.round(move.x+(move.tx-move.x)*i/20),y:Math.round(move.y+(move.ty-move.y)*i/20)}); await new Promise(resolve=>setTimeout(resolve,12)); }
  await contents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:move.tx,y:move.ty});
  await contents.executeJavaScript('new Promise(resolve => setTimeout(resolve,200))');
  await writeFile('/tmp/leetanki-design-docked.png', (await contents.capturePage()).toPNG());
  await wait("document.querySelector('[data-workspace-pane=framework]').getBoundingClientRect().top >= document.querySelector('[data-workspace-pane=board]').getBoundingClientRect().bottom-3");
  await contents.executeJavaScript("document.querySelector('[aria-controls=runbook-phase-requirements]').click()");
  await wait("!!document.querySelector('#runbook-phase-requirements input')");
  if(!await contents.executeJavaScript("document.querySelector('#runbook-phase-requirements input').checked && document.body.textContent.includes('9/9 phases') && document.querySelector('[data-workspace-pane=board]').contains(window.__designCanvas)")) throw new Error('Moving a pane reset the runbook or canvas.');
  const close = title => contents.executeJavaScript(`([...document.querySelectorAll('.dv-tab')].find(n=>n.textContent.trim()===${JSON.stringify(title)})).querySelector('button').click()`);
  const select = (label,value) => contents.executeJavaScript(`(() => {const el=document.querySelector('select[aria-label="'+${JSON.stringify(label)}+'"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await close('Drawing board'); await wait("!document.querySelector('[data-workspace-pane=board]')");
  await select('Pane content','board');
  await contents.executeJavaScript("[...document.querySelectorAll('button')].find(n=>n.textContent.includes('Add pane')).click()");
  await wait("!!document.querySelector('[data-workspace-pane=board] canvas')");
  if(!await contents.executeJavaScript("document.querySelector('[data-workspace-pane=board]').contains(window.__designCanvas)")) throw new Error('Reopening a drawing remounted its canvas.');
  await contents.executeJavaScript("document.querySelector('[aria-label=\"Layout name\"]').focus()"); await contents.insertText('Design practice');
  await contents.executeJavaScript("[...document.querySelectorAll('button')].find(n=>n.textContent.trim()==='Save layout').click()");
  await wait("document.body.textContent.includes('Saved “Design practice”.')");
  await close('Review'); await wait("!document.querySelector('[data-workspace-pane=review]')");
  await select('Saved design layouts','Design practice'); await wait("!!document.querySelector('[data-workspace-pane=review]')");
  if(!await contents.executeJavaScript("document.querySelector('#runbook-phase-requirements input').checked && document.querySelector('[data-workspace-pane=board]').contains(window.__designCanvas)")) throw new Error('Restoring a layout reset session state.');
  const saved=await contents.executeJavaScript("localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('design-dock-layout:')))");
  await contents.reload(); await wait("!!document.querySelector('[data-workspace-pane=board] canvas') && !!document.querySelector('[data-workspace-pane=framework]')");
  if(!await contents.executeJavaScript(`(() => {const current=JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('design-dock-layout:'))));return Object.keys(current.layout.panels).sort().join()===Object.keys(JSON.parse(${JSON.stringify(saved)}).layout.panels).sort().join();})()`)) throw new Error('Design pane layout did not survive reload.');
  const groups=await contents.executeJavaScript("document.querySelector('[data-workspace-docking=design]').querySelectorAll('.dv-groupview').length");
  await contents.executeJavaScript("window.__designAfterReloadCanvas=document.querySelector('[data-workspace-pane=board] canvas')");
  shell.setMinimumSize(0,0); shell.setSize(520,950);
  await wait("innerWidth<=520 && document.querySelector('[data-workspace-docking=design]').querySelectorAll('.dv-groupview').length===1");
  if(!await contents.executeJavaScript("document.documentElement.scrollWidth<=innerWidth+1 && window.__designAfterReloadCanvas.isConnected")) throw new Error('Compact design panes overflowed or remounted the canvas.');
  shell.setSize(1600,1050);
  await wait(`document.querySelector('[data-workspace-docking=design]').querySelectorAll('.dv-groupview').length===${groups}`);
  if(!await contents.executeJavaScript("document.querySelector('[data-workspace-pane=board]').contains(window.__designAfterReloadCanvas)")) throw new Error('Returning to desktop remounted the drawing.');
  return { checklist: true, timer: true, playbook: true, scale: true, ninePhases: true, movablePanes: true, sameCanvas: true, layoutRestore: true, compact: true };


}

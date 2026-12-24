import { writeFile } from 'node:fs/promises';
export async function browserDockSmoke({ win, appView, origin, tabs, active, dock, controls }) {
  win.show(); win.setSize(1600, 1000);
  const js = expression => appView.webContents.executeJavaScript(expression, true);
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (fn, label) => { const end = Date.now() + 20000; while (Date.now() < end) { if (await fn()) return; await pause(50); } throw new Error(`Browser docking: ${label}`); };
  const assert = (value, label) => { if (!value) throw new Error(`Browser docking: ${label}`); };
  const click = text => js(`(() => { const button = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === ${JSON.stringify(text)}); if (!button) throw new Error('Missing button: '+${JSON.stringify(text)}); button.click(); })()`);
  const browser = tabs.get(active()).view;
  await browser.webContents.loadURL(`${origin}/api/desktop/health?docking=1`);
  await browser.webContents.executeJavaScript("window.__browserContinuity = 'preserved'");
  const identity = browser.webContents.id;
  const fixture = JSON.parse(process.env.LEETANKI_BROWSER_DOCK_FIXTURE);
  const slot = 'document.querySelector("[data-native-browser-slot]")';
  const aligned = async () => {
    if (!dock()?.bounds || !browser.getVisible()) return false;
    const rect = await js(`(() => { const r = ${slot}?.getBoundingClientRect(); return r && {x:r.x,y:r.y,width:r.width,height:r.height}; })()`);
    if (!rect) return false;
    const app = appView.getBounds(), native = browser.getBounds(), toolbar = controls().getBounds();
    return Math.abs(native.x - rect.x - app.x) < 2 && Math.abs(toolbar.y - rect.y - app.y) < 2 && Math.abs(native.width - rect.width) < 2 && Math.abs(native.y + native.height - rect.y - rect.height - app.y) < 2;
  };
  for (const route of ['/notes', `/study/${fixture.source}`, `/problems/${fixture.slug}/solve`]) {
    await appView.webContents.loadURL(`${origin}${route}`);
    await until(aligned, `native browser should align with ${route}`);
    win.setSize(1440, 900); await until(aligned, 'browser follows window resize');
    win.setSize(1600, 1000); await until(aligned, 'browser follows restored window size'); await pause(300);
    assert(appView.getBounds().width === win.getContentSize()[0], 'app should reclaim the old fixed browser column');
    assert(browser.webContents.id === identity && await browser.webContents.executeJavaScript("window.__browserContinuity === 'preserved'"), 'switching workspaces must preserve websites');
    await until(() => controls().webContents.executeJavaScript('!!document.querySelector("#tabs .tab")'), 'browser controls should load');
    if (route.endsWith('/solve')) {
      win.setSize(3200, 1200); await until(aligned, 'wide drawing workspace'); await pause(400);
      await until(() => js(`!!document.querySelector('.excalidraw [data-testid="toolbar-freedraw"]')`), 'drawing tools should load');
      let sawInlineDialog = false;
      for (const tool of ['freedraw', 'rectangle', 'ellipse', 'arrow', 'text']) {
        const point = await js(`(() => { const input = document.querySelector('.excalidraw [data-testid="toolbar-${tool}"]'); const r = input.closest('label').getBoundingClientRect(); return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}; })()`);
        appView.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});
        appView.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
        await pause(300);
        sawInlineDialog ||= await js(`!!document.querySelector('.excalidraw [role="dialog"]')`);
        assert(await aligned() && controls().getVisible(), `Excalidraw ${tool} must keep native browser visible`);
      }
      assert(sawInlineDialog, `exercise real inline Excalidraw dialog: ${await js(`JSON.stringify({width:document.querySelector('.excalidraw').getBoundingClientRect().width,text:document.querySelector('.excalidraw').innerText.slice(0,1800)})`)}`);
      win.setSize(1600, 1000); await until(aligned, 'restore width after tool check');
      assert(await browser.webContents.executeJavaScript("window.__browserContinuity === 'preserved'"), 'drawing tools preserve website state');
    }
    if (route.startsWith('/study/')) {
      await js(`(() => { const tab=[...document.querySelectorAll('button')].find(n=>/^Blocks\\s/.test(n.textContent.trim())); if(tab) tab.click(); })()`);
      await until(() => js('!!document.querySelector("[data-testid=notebook-python-visualize]")'), 'notebook Visualize button loads');
      await js(`document.querySelector('[aria-label="Increase notebook zoom"]').click()`);
      await until(() => js(`getComputedStyle(document.querySelector('[data-journal-block-id="zoom-text"] [data-notebook-text-content]')).zoom === '1.25'`), 'pane zoom enlarges text');
      await js(`(() => { const node = document.querySelector('[aria-label="Block 1 zoom"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(node,'150'); node.dispatchEvent(new Event('change',{bubbles:true})); })()`);
      await until(() => js(`getComputedStyle(document.querySelector('[data-journal-block-id="tutor-code"] [data-notebook-code-content]')).zoom === '1.5'`), 'code block overrides pane zoom');
      assert(await js(`getComputedStyle(document.querySelector('[data-journal-block-id="zoom-text"] [data-notebook-text-content]')).zoom === '1.25' && getComputedStyle(document.querySelector('[data-journal-block-id="zoom-board"]')).zoom === '1'`), 'block override leaves text and drawing coordinates independent');
      for (const mode of ['preview','edit']) {
        if(mode==='edit') {
          await js(`document.querySelector('[data-journal-block-id="tutor-code"] [aria-label="Edit block 1"]').click()`);
          await until(() => js(`!!document.querySelector('[aria-label="Code block editor"]')`), 'editable code block loads');
          await until(() => js(`parseFloat(getComputedStyle(document.querySelector('[aria-label="Code block editor"]').closest('.monaco-editor').querySelector('.view-lines')).fontSize) >= 19`), 'Monaco uses the block text scale without canvas transforms');
        }
        await js(`document.querySelector('[data-testid="notebook-python-visualize"]').click()`);
        await until(() => js('!!document.querySelector("[data-testid=python-tutor-dialog]")'), `Python Tutor opens from ${mode}`);
        await until(() => !browser.getVisible() && !controls().getVisible(), 'Python Tutor hides native browser overlay');
        assert(await js(`document.querySelector('[data-testid="python-tutor-dialog"]').parentElement === document.body`), 'visualizer portal escapes pane clipping');
        assert(await js(`decodeURIComponent(document.querySelector('[data-testid="python-tutor-iframe"]').src).includes('print(fib(5))')`), 'visualizer receives notebook code');
        await js(`document.querySelector('[data-testid="python-tutor-invocation"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true}))`);
        assert(await js(`document.querySelector('[data-testid="python-tutor-dialog"]') !== null`), 'visualizer keyboard input stays in the dialog');
        await js(`document.querySelector('[data-testid="python-tutor-close"]').click()`);
        await until(aligned, 'closing notebook visualizer restores browser');
      }
    }
    if (route.startsWith('/study/')) {
      await appView.webContents.reload();
      await until(() => js(`document.querySelector('[aria-label="Block 1 zoom"]')?.value === '150' && document.querySelector('[aria-label="Reset notebook zoom"]')?.textContent === '125%'`), 'reading zoom restores after reload');
      await js(`(() => { const node=document.querySelector('[aria-label="Block 1 zoom"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(node,'pane'); node.dispatchEvent(new Event('change',{bubbles:true})); document.querySelector('[aria-label="Reset notebook zoom"]').click(); })()`);
      await until(aligned, 'zoom changes keep native browser aligned');
    }
    // Native toolbar keeps the existing tab, address and find controls.
    await controls().webContents.executeJavaScript("window.desktop.command({type:'find-open'})");
    await until(() => controls().getBounds().height === 158, 'find toolbar should resize inside the pane');
    await controls().webContents.executeJavaScript("window.desktop.command({type:'find-close'})");
    await until(() => controls().getBounds().height === 118, 'find toolbar should collapse');
    // Maximize/restore and move below another pane using real tab dragging.
    const tabPoint = await js(`(() => { const tab = [...document.querySelectorAll('.dv-tab')].find(node => node.textContent.trim() === 'Browser'); const r = tab.getBoundingClientRect(); return {x:Math.round(r.x+35),y:Math.round(r.y+r.height/2)}; })()`);
    for (const clickCount of [1, 2]) { appView.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount,...tabPoint}); appView.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount,...tabPoint}); }
    await until(async () => await js(`(() => { const r = ${slot}.getBoundingClientRect(); return r.width > innerWidth*.65; })()`), 'maximize browser');
    await until(aligned, 'maximized native bounds');
    await click('Restore panes'); await until(aligned, 'restore native bounds'); await pause(300);
    const drag = await js(`(() => { const tab = [...document.querySelectorAll('.dv-tab')].find(node => node.textContent.trim() === 'Browser'); const r = tab.getBoundingClientRect(); const other = document.querySelector('[data-study-pane="source"], [data-notes-pane="editor"], [data-practice-pane="problem"]').getBoundingClientRect(); return {x:Math.round(r.x+35),y:Math.round(r.y+r.height/2),tx:Math.round(other.x+other.width/2),ty:Math.round(other.bottom-20)}; })()`);
    appView.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:drag.x,y:drag.y});
    await until(() => !browser.getVisible() && !controls().getVisible(), 'native views hide during dragging');
    for (let step=1;step<=20;step++) { appView.webContents.sendInputEvent({type:'mouseMove',x:Math.round(drag.x+(drag.tx-drag.x)*step/20),y:Math.round(drag.y+(drag.ty-drag.y)*step/20),button:'left',movementX:1,movementY:1}); await pause(12); }
    appView.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:drag.tx,y:drag.ty});
    await until(aligned, 'native browser follows dragged pane');
    await until(() => js(`${slot}.getBoundingClientRect().y > ${drag.y+30}`), `browser should move below another pane (${route})`);
    // Native layers cannot cover local dialogs.
    await js("const dialog = document.createElement('dialog'); dialog.id = 'dock-check-dialog'; dialog.textContent = 'App dialog'; document.body.append(dialog); dialog.showModal();");
    await until(() => !browser.getVisible() && !controls().getVisible(), 'app dialog hides native surfaces');
    await js("document.querySelector('#dock-check-dialog').remove()"); await until(aligned, 'closing dialog restores browser');
    await js("const modal = document.createElement('div'); modal.id = 'dock-check-modal'; modal.setAttribute('role','dialog'); modal.textContent = 'App modal'; document.body.append(modal);");
    await until(() => !browser.getVisible() && !controls().getVisible(), 'ARIA app modal hides native surfaces');
    await js("document.querySelector('#dock-check-modal').remove()"); await until(aligned, 'closing app modal restores browser');
    // Reload restores the saved docking position without reloading the website.
    await pause(300);
    const before = await js(`${slot}.getBoundingClientRect().y`);
    await js('window.__dockReload = true');
    appView.webContents.reload();
    await until(() => js(`!window.__dockReload && !!${slot}`), 'new app document should mount');
    await until(aligned, 'saved browser pane restores after app reload');
    await pause(300);
    const restoredY = await js(`${slot}.getBoundingClientRect().y`);
    assert(Math.abs(restoredY - before) < 3, `saved pane placement should restore (${route}: ${before} -> ${restoredY}; ${JSON.stringify(await js(`(() => { const r = document.querySelector('[data-workspace-docking], [data-study-docking]').getBoundingClientRect(); return {y:r.y,height:r.height}; })()`))})`);
    assert(await browser.webContents.executeJavaScript("window.__browserContinuity === 'preserved'"), 'layout restore must keep website state');
    const companion = route === '/notes' ? 'connections' : route.startsWith('/study/') ? 'cards' : 'notes';
    if (route.endsWith('/solve')) await js("document.querySelector('[data-workspace-toolbar] button[aria-controls]').click()");
    await js(`(() => { const set = (label, value) => { const node = document.querySelector('[aria-label="'+label+'"]'); const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; setter.call(node,value); node.dispatchEvent(new Event('change',{bubbles:true})); }; set('Pane content',${JSON.stringify(companion)}); set('New pane placement','within'); })()`);
    await click('＋ Add pane');
    await until(() => !browser.getVisible() && !controls().getVisible(), 'inactive browser tab hides both native surfaces');
    const browserTabPoint = await js(`(() => { const r = [...document.querySelectorAll('.dv-tab')].find(node => node.textContent.trim() === 'Browser').getBoundingClientRect(); return {x:Math.round(r.x+25),y:Math.round(r.y+r.height/2)}; })()`);
    appView.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...browserTabPoint});
    appView.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...browserTabPoint});
    await until(aligned, 'selecting browser tab restores both native surfaces');
    await js("[...document.querySelectorAll('.dv-tab')].find(node => node.textContent.trim() === 'Browser').querySelector('[aria-label=\"Close tab\"]').click()");
    await until(() => !browser.getVisible() && !controls().getVisible(), 'closing browser pane hides native surfaces');
    if (route.endsWith('/solve')) {
      await click('Workspace only');
      await until(() => js("document.documentElement.dataset.workspaceOnly === 'true' && !document.querySelector('[data-practice-session-controls]').checkVisibility()"), 'workspace-only mode hides session controls');
      await click('Browser');
      await until(aligned, 'toolbar opens Browser in workspace-only mode');
      assert(controls().getVisible() && await browser.webContents.executeJavaScript("window.__browserContinuity === 'preserved'"), 'workspace-only browser keeps its controls and current page');
      await js("document.querySelector('[data-workspace-menu] summary').click()");
      await click('Restore navigation');
      await until(() => js("!document.documentElement.dataset.workspaceOnly"), 'navigation restores');
      await js("[...document.querySelectorAll('.dv-tab')].find(node => node.textContent.trim() === 'Browser').querySelector('[aria-label=\"Close tab\"]').click()");
      await until(() => !browser.getVisible() && !controls().getVisible(), 'closing the reopened browser hides native surfaces');
    }
    await win.webContents.executeJavaScript("window.desktop.command({type:'toggle'})");
    await until(aligned, 'Show browser reopens a docked pane');
    // Remote website gets no docking bridge, even at the same loopback origin.
    assert(await browser.webContents.executeJavaScript("typeof window.workspaceBrowser === 'undefined'"), 'remote browser must have no workspace IPC bridge');
  }
  // Focus controls reserve layout space above native views, even with the navbar hidden.
  await js(`(async () => { const current = await fetch('/api/focus').then(r=>r.json()); const result = await fetch('/api/focus',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date:current.day.date,revision:current.day.revision,command:{type:'start',objective:'Native browser focus check',taskIds:[]}})}); if(!result.ok) throw new Error(await result.text()); })()`);
  await js("window.dispatchEvent(new Event('focus'))");
  await until(() => js('!!document.querySelector("[data-focus-control]")'), 'global Focus bar appears');
  await until(aligned, 'native browser follows Focus bar layout');
  assert(await js(`document.querySelector('[data-focus-control]').getBoundingClientRect().bottom <= ${slot}.getBoundingClientRect().top`), 'native browser cannot cover Focus controls');
  await js("document.documentElement.dataset.workspaceOnly='true'");
  await until(aligned, 'native browser follows workspace-only Focus controls');
  assert(await js("document.querySelector('[data-focus-control]').checkVisibility()"), 'Focus remains available with hidden navbar');
  assert(await js("Notification.permission === 'granted'"), 'local desktop app can send break notifications');
  await click('End Focus');
  await until(() => js("document.querySelector('[data-focus-control]').innerText.includes('Break')"), 'End Focus works beside native browser');
  await js("delete document.documentElement.dataset.workspaceOnly"); await until(aligned, 'browser restores after Focus control check');
  // Edit the saved attempt through the actual server action, then reload.
  await appView.webContents.loadURL(`${origin}/problems/${fixture.slug}`);
  const duration = `[data-attempt-duration="${fixture.attemptId}"]`;
  await until(() => js(`!!document.querySelector('${duration}')`), 'attempt duration loads');
  await js(`document.querySelector('${duration}').click()`);
  await until(() => js(`(() => { if (!document.querySelector('[aria-label="Attempt minutes"]')) document.querySelector('${duration}')?.click(); return !!document.querySelector('[aria-label="Attempt minutes"]'); })()`), 'time editor opens');
  await js(`(() => { const set = (label, value) => { const node = document.querySelector('[aria-label="'+label+'"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,value); node.dispatchEvent(new Event('input',{bubbles:true})); }; set('Attempt minutes','38'); set('Attempt seconds','11'); })()`);
  await click('Save time');
  await until(() => js(`document.querySelector('${duration}')?.textContent.includes('38m 11s')`), 'time edit saves');
  appView.webContents.reload();
  await until(() => js(`document.querySelector('${duration}')?.textContent.includes('38m 11s')`), 'time edit persists after reload');
  await pause(200);
  await writeFile('/tmp/leetanki-browser-docking.png', (await appView.webContents.capturePage()).toPNG());
  await writeFile('/tmp/leetanki-browser-docking-controls.png', (await controls().webContents.capturePage()).toPNG());
  await writeFile('/tmp/leetanki-browser-docking-page.png', (await browser.webContents.capturePage()).toPNG());
  const full = () => !dock() && !browser.getVisible() && !controls().getVisible() && appView.getBounds().width === win.getContentSize()[0];
  const visit = async path => { await js(`document.querySelector('a[href="${path}"]').click()`); await until(() => js(`location.pathname === ${JSON.stringify(path)}`), `open ${path}`); await pause(400); };
  // A Browser pane inside a workspace stays there, for client-side and full page changes.
  for (const page of ['/docs', '/journal', '/analytics', '/settings']) {
    await appView.webContents.loadURL(`${origin}/notes`); await until(aligned, `browser returns in Notes before ${page}`);
    await visit(page); assert(full(), `${page} must not open the browser after Notes`);
  }
  await appView.webContents.loadURL(`${origin}/notes`); await until(aligned, 'browser returns in Notes');
  await appView.webContents.loadURL(`${origin}/study`); await pause(400);
  assert(full(), 'a full page load must not open the browser after Notes');
  // Opened on an ordinary page, it follows between ordinary pages and survives a workspace visit.
  await win.webContents.executeJavaScript("window.desktop.command({type:'toggle'})");
  const split = () => !dock() && browser.getVisible() && !controls().getVisible() && appView.getBounds().width < win.getContentSize()[0];
  await until(split, 'browser opens beside an ordinary page');
  await visit('/journal'); assert(split(), 'browser opened by hand stays open on the next page');
  await visit('/notes'); await until(aligned, 'browser comes along into Notes');
  await visit('/journal'); await until(split, 'browser opened by hand is still open after Notes');
  assert(await browser.webContents.executeJavaScript("window.__browserContinuity === 'preserved'"), 'leaving a dock workspace must preserve websites');
  if (fixture.google?.length) {
    const { googleEditorSmoke } = await import('./google-editor-smoke.mjs');
    await googleEditorSmoke({ win, appView, tabs, active, origin, fixture });
  }
}

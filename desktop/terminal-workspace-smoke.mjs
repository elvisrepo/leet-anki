import { writeFile } from 'node:fs/promises';
export async function terminalWorkspaceSmoke({ win, appView, origin, terminals, tabs }) {
  win.show(); win.setSize(1800, 1050);
  const fixture = JSON.parse(process.env.LEETANKI_TERMINAL_FIXTURE);
  const js = async value => { const result = await appView.webContents.executeJavaScript(`(() => { try { return { value: (${value}) }; } catch(error) { return { error: error.stack || error.message }; } })()`, true); if (result.error) throw new Error(`${result.error} in ${value.slice(0,250)}`); return result.value; };
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (check, label) => { const end = Date.now() + 20000; while (Date.now() < end) { if (await check()) return; await pause(50); } throw new Error(`Terminal workspace: ${label}; sessions ${JSON.stringify([...terminals.sessions.values()].map(session => ({id:session.id,status:session.status,token:session.token,buffer:session.buffer.slice(-240)})))}`); };
  const assert = (value, message) => { if (!value) throw new Error(`Terminal workspace: ${message}`); };
  const click = label => js(`(() => { const button = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === ${JSON.stringify(label)}); if (!button) throw new Error('Missing button '+${JSON.stringify(label)}); button.click(); })()`);
  const select = (label, value) => js(`(() => { const node = document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(node,${JSON.stringify(value)}); node.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  const fill = (label, value) => js(`(() => { const node = document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,${JSON.stringify(value)}); node.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  const command = async (id, text) => {
    appView.webContents.focus();
    await appView.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await js(`document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"] .xterm-helper-textarea').focus()`);
    await appView.webContents.insertText(text);
    appView.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' }); appView.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
  };
  const text = id => js(`document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"] .xterm-screen')?.textContent || ''`);
  const closeTab = id => js(`(() => { const tab = [...document.querySelectorAll('.dv-tab')].find(node => node.textContent.includes(${JSON.stringify(id.slice(-4))})); tab.querySelector('[aria-label="Close tab"]').click(); })()`);
  const idOf = () => js("[...document.querySelectorAll('[data-terminal-pane]')].at(-1)?.getAttribute('data-terminal-pane')");
  let herdrId;
  try {
    await appView.webContents.loadURL(`${origin}/study/${fixture.emptyTopic}`);
    await wait(() => js("!!document.querySelector('[data-study-pane=notebook] [data-testid=study-notes]') && !document.body.textContent.includes('Checking browser drafts') && !!document.querySelector('option[value=browser]') && !!document.querySelector('option[value=\"new:terminal\"]')"), 'empty topic notebook is ready');
    if (await js("!!document.querySelector('[data-native-browser-slot]')")) {
      await win.webContents.executeJavaScript("window.desktop.command({type:'toggle'})");
    }
    await wait(() => js("document.querySelectorAll('[data-study-pane]').length === 1 && !!document.querySelector('[data-study-pane=notebook]')"), 'empty topic defaults to just Notebook');
    assert(!await js("document.querySelector('option[value=source]') !== null"), 'empty topic has no current source option');
    await select('New pane placement', 'right');
    await select('Pane content', 'new:terminal'); await click('＋ Add pane');
    await wait(() => js("!!document.querySelector('[data-terminal-pane]')"), 'terminal pane opens without a material').catch(async error => {
      const state = await js("({ selected: document.querySelector('[aria-label=\"Pane content\"]').value, panes: [...document.querySelectorAll('[data-study-pane]')].map(pane => pane.dataset.studyPane), terminalBridge: Boolean(window.workspaceTerminal), notice: document.querySelector('[data-study-docking] [role=status]')?.textContent })");
      throw new Error(`${error.message}; ${JSON.stringify(state)}`);
    });
    await wait(() => js("!!document.querySelector('[data-terminal-pane] .xterm-helper-textarea')"), 'terminal opens without a material');
    await select('Pane content', 'browser'); await click('＋ Add pane');
    const threePanes = () => js(`(() => {
      const panes = [...document.querySelectorAll('[data-study-pane]')];
      return panes.length === 3 && panes.every(pane => pane.checkVisibility())
        && panes.some(pane => pane.dataset.studyPane === 'notebook')
        && panes.some(pane => pane.dataset.studyPane.startsWith('terminal:'))
        && panes.some(pane => pane.dataset.studyPane === 'browser');
    })()`);
    await wait(threePanes, 'notebook, terminal and browser are visible together');
    appView.webContents.focus();
    appView.webContents.sendInputEvent({ type: 'mouseMove', x: 20, y: 12 });
    const shortcutsPoint = await js(`(() => {
      const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'Shortcuts');
      const box = button.getBoundingClientRect();
      return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
    })()`);
    appView.webContents.sendInputEvent({ type: 'mouseMove', ...shortcutsPoint });
    const tooltip = 'document.querySelector("[data-study-shortcut-tip]")';
    await wait(() => js(`${tooltip}?.checkVisibility() && ${tooltip}.textContent.includes('characters.ts:120')`), 'hover shows Study shortcut tips');
    const overlapsBrowser = await js(`(() => {
      const tip = ${tooltip}.getBoundingClientRect(), slot = document.querySelector('[data-native-browser-slot]').getBoundingClientRect();
      return tip.left < slot.right && tip.right > slot.left && tip.top < slot.bottom && tip.bottom > slot.top;
    })()`);
    if (overlapsBrowser) await wait(() => ![...tabs.values()].some(tab => tab.view.getVisible()), 'native browser yields to an overlapping shortcut tip');
    appView.webContents.sendInputEvent({ type: 'mouseMove', x: 20, y: 12 });
    await wait(() => js(`!${tooltip}`), 'moving away hides the tip');
    await js("[...document.querySelectorAll('button')].find(node => node.textContent === 'Shortcuts').focus()");
    await wait(() => js(`${tooltip}?.checkVisibility()`), 'keyboard focus shows shortcut tips');
    await js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
    await wait(() => js(`!${tooltip}`), 'Escape dismisses shortcut tips');
    await wait(() => [...tabs.values()].some(tab => tab.view.getVisible()), 'native browser docks without a material').catch(async error => {
      const state = await js(`({ hidden: document.hidden, tip: Boolean(${tooltip}), slot: document.querySelector('[data-native-browser-slot]')?.getBoundingClientRect().toJSON() })`);
      throw new Error(`${error.message}; ${JSON.stringify({ ...state, tabErrors: [...tabs.values()].map(tab => tab.error) })}`);
    });
    await js('window.__topicDockReload = true'); appView.webContents.reload();
    await wait(async () => await js('!window.__topicDockReload') && await threePanes(), 'empty topic restores all three panes');
    await wait(() => js("!!document.querySelector('[data-study-pane=notebook] [data-testid=study-notes]') && !document.body.textContent.includes('Checking browser drafts')"), 'restored topic notebook is ready');

    await select('Pane content', 'files'); await click('＋ Add pane');
    await wait(() => js("!!document.querySelector('[data-project-files] button[title=\"PROJECT-STATUS.md\"]')"), 'file tree opens the remembered folder');
    assert(await js(`document.querySelector('[data-study-pane=files]').getBoundingClientRect().left < document.querySelector('[data-study-pane=notebook]').getBoundingClientRect().left`), 'Files opens at the left edge of the workspace');
    await js("document.querySelector('[data-project-files] button[title=\"PROJECT-STATUS.md\"]').click()");
    await wait(() => js("document.querySelector('[data-project-file=\"PROJECT-STATUS.md\"] h1')?.textContent === 'Project status'"), 'Markdown renders in a docked viewer');
    await writeFile('/tmp/leetanki-project-files.png', (await appView.webContents.capturePage()).toPNG());
    await click('View source');
    await wait(() => js("document.querySelector('[data-project-file=\"PROJECT-STATUS.md\"] pre')?.textContent.startsWith('# Project status')"), 'Markdown source is available');
    await js("document.querySelector('[data-project-files] button[title=\"src\"]').click()");
    await wait(() => js("!!document.querySelector('[data-project-files] button[title=\"src/main.ts\"]')"), 'directories expand in the file tree');
    await js("document.querySelector('[data-project-files] button[title=\"src/main.ts\"]').click()");
    await wait(() => js("!!document.querySelector('[data-project-file=\"src/main.ts\"] .hljs-keyword')"), 'code opens with syntax highlighting');
    assert(await js("[...document.querySelectorAll('.dv-tab')].filter(tab => /^(PROJECT-STATUS\\.md|main\\.ts)$/.test(tab.textContent.trim())).map(tab => tab.closest('.dv-groupview')).reduce((groups, group) => groups.add(group), new Set()).size === 1"), 'open files share a tab group');
    await js('window.__filesReload = true'); appView.webContents.reload();
    await wait(() => js("!window.__filesReload && !!document.querySelector('[data-project-files] button[title=\"PROJECT-STATUS.md\"]') && !!document.querySelector('[data-project-file=\"src/main.ts\"] .hljs-keyword') && !!document.querySelector('[data-project-file=\"PROJECT-STATUS.md\"] h1')"), 'file tree and viewer tabs restore after reload');
    await click('Changes');
    await wait(() => js("!!document.querySelector('[aria-label=Unstaged] [title=\"PROJECT-STATUS.md\"]') && !!document.querySelector('[aria-label=Untracked] [title=\"src/main.ts\"]')"), 'Git lists modified and untracked files');
    await js("document.querySelector('[aria-label=Unstaged] [title=\"PROJECT-STATUS.md\"]').click()");
    const diffVisible = () => js("document.querySelector('[data-project-diff=\"PROJECT-STATUS.md\"] [data-diff-line=add] code')?.textContent.includes('Read **local files**') && document.querySelector('[data-project-diff=\"PROJECT-STATUS.md\"] [data-diff-line=remove] code')?.textContent.includes('Old project text')");
    await wait(diffVisible, 'diff shows added and removed lines separately');
    await js("document.querySelector('[aria-label=\"Next change\"]').click()");
    await wait(() => js("document.activeElement?.matches('[data-diff-hunk]')"), 'next change focuses the hunk');
    await writeFile(`${fixture.cwd}/project/PROJECT-STATUS.md`, '# Project status\n\nRead **local files** while studying.\n\nUpdated during review.\n');
    await wait(() => js("document.querySelector('[data-project-diff=\"PROJECT-STATUS.md\"]')?.textContent.includes('Updated during review.')"), 'open diff refreshes after a project edit');
    await js("[...document.querySelectorAll('summary')].find(node => node.textContent === 'Commit graph').click()");
    await wait(() => js("document.querySelectorAll('[data-project-commit]').length === 3 && document.querySelector('[data-project-commit-graph]').textContent.includes('review-notes')"), 'commit graph loads the repository history and branches');
    await js("document.querySelector('[data-project-commit][title^=\"Initial status ·\"]').click()");
    await wait(() => js("document.querySelector('[aria-label=\"Files changed in commit\"]')?.textContent.includes('PROJECT-STATUS.md')"), 'commit selection shows changed files');
    await writeFile('/tmp/leetanki-project-changes.png', (await appView.webContents.capturePage()).toPNG());
    appView.webContents.focus();
    appView.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'P', modifiers: ['control'] });
    appView.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'P', modifiers: ['control'] });
    await wait(() => js("!!document.querySelector('dialog[open][aria-label=\"Quick Open\"]')"), 'Ctrl+P opens Quick Open');
    await fill('Project file name', 'PROJECT-STATUS.md:3');
    await wait(() => js("!!document.querySelector('[aria-label=\"Matching files\"] button')"), 'Quick Open finds the file');
    await js("document.querySelector('[aria-label=\"Matching files\"] button').click()");
    await wait(() => js("!!document.querySelector('[data-project-file=\"PROJECT-STATUS.md\"] [data-project-line=\"3\"]')"), 'Quick Open jumps inside the existing file tab');
    await click('Find in Files');
    await wait(() => js("!!document.querySelector('dialog[open][aria-label=\"Find in Files\"]')"), 'Find in Files opens');
    await fill('Search project text', 'const ready');
    await wait(() => js("!document.querySelector('dialog[open] button[type=submit]')?.disabled"), 'folder is loaded for search');
    await js("document.querySelector('dialog[open] button[type=submit]').click()");
    await wait(() => js("!!document.querySelector('[aria-label=\"Search results\"] button')"), 'Find in Files returns a matching line');
    await js("document.querySelector('[aria-label=\"Search results\"] button').click()");
    await wait(() => js("!!document.querySelector('[data-project-file=\"src/main.ts\"] [data-project-line=\"1\"]')"), 'search result jumps to its line');
    await js('window.__diffReload = true'); appView.webContents.reload();
    await wait(async () => await js('!window.__diffReload') && await diffVisible(), 'diff restores after reload');
    await wait(() => js("!!document.querySelector('[data-project-changes]') && !!document.querySelector('[data-study-pane=notebook] [data-testid=study-notes]') && !document.body.textContent.includes('Checking browser drafts')"), 'Changes view and notebook are ready after reload');
    await click('Reset panes');
    await wait(() => js("document.querySelectorAll('[data-study-pane]').length === 1 && !!document.querySelector('[data-study-pane=notebook]')"), 'reset restores the notebook-only layout');

    const addMaterial = async placement => {
      await select('Pane content', 'new:material'); await select('New pane placement', placement); await click('＋ Add pane');
      await wait(() => js("!!document.querySelector('dialog[open][aria-labelledby=add-material-title]')"), 'Add pane opens the material dialog');
      assert(await js(`(() => { const topic = document.querySelector('[aria-label="Study topic for material"]'); return topic.disabled && topic.value === ${JSON.stringify(fixture.emptyTopic)}; })()`), 'pane creation uses the current Study topic');
    };
    await addMaterial('below');
    await js("document.querySelector('[aria-label=\"Close add material\"]').click()");
    await wait(() => js("!document.querySelector('dialog[open][aria-labelledby=add-material-title]') && document.querySelectorAll('[data-study-pane]').length === 1"), 'cancelling leaves the pane layout intact');
    await addMaterial('below');
    await click('Web link');
    await fill('Material title', 'Docked course');
    await fill('Material URL', 'https://example.com/course');
    await click('Add material');
    await wait(() => js("!!document.querySelector('[aria-label=\"Pane: Docked course\"] [data-study-companion-source]')"), 'new link opens in its own pane');
    assert(await js(`location.pathname.endsWith(${JSON.stringify(fixture.emptyTopic)}) && document.querySelector('[aria-label="Pane: Docked course"]').getBoundingClientRect().top > document.querySelector('[data-study-pane=notebook]').getBoundingClientRect().top`), 'new link opens below the Notebook on the same topic');
    await addMaterial('within');
    await js(`(() => {
      const field = document.querySelector('[aria-label="Upload book PDF"]'), transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(fixture.pdf)}), char => char.charCodeAt(0))], 'Docked book.pdf', { type: 'application/pdf' }));
      field.files = transfer.files; field.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await wait(() => js("document.querySelector('[aria-label=\"Material title\"]')?.value === 'Docked book'"), 'PDF title derives from the selected file');
    await click('Add material');
    await wait(() => js(`(() => {
      const rendered = root => !!root && Array.from(root.querySelectorAll('*')).some(node =>
        node.tagName === 'IMG' && node.naturalWidth > 100 || rendered(node.shadowRoot));
      return rendered(document.querySelector('[aria-label="Pane: Docked book"]'));
    })()`), 'uploaded PDF renders in its reader');
    assert(await js(`(() => {
      const tabs = [...document.querySelectorAll('.dv-tab')];
      return ['Docked course', 'Docked book'].map(title => tabs.find(tab => tab.textContent.trim() === title)?.closest('.dv-groupview')).every((group, index, groups) => group && group === groups[0]);
    })()`), 'PDF opens as a tab in the active material group');
    await click('Reset panes');
    await wait(() => js("document.querySelectorAll('[data-study-pane]').length === 1"), 'finish the material check with the Notebook visible');

    for (const route of ['/notes', `/study/${fixture.source}`, `/problems/${fixture.slug}/solve`]) {
      await appView.webContents.loadURL(`${origin}${route}`);
      await wait(() => js("!!document.querySelector('option[value=\"new:terminal\"]')"), 'desktop terminal menu');
      if (route.endsWith('/solve')) await js("document.querySelector('[data-workspace-toolbar] button[aria-controls]').click()");
      // Hide the browser to keep native layers out of keyboard and drag tests.
      if (await js("!!document.querySelector('[data-native-browser-slot]')")) { await win.webContents.executeJavaScript("window.desktop.command({type:'toggle'})"); await wait(() => js("!document.querySelector('[data-native-browser-slot]')"), 'browser closed'); }
      await select('Pane content', 'new:terminal'); await select('New pane placement', 'below'); await click('＋ Add pane');
      await wait(() => js("!!document.querySelector('[data-terminal-pane] .xterm-helper-textarea')"), 'terminal renderer');
      const id = await idOf();
      await fill('Terminal folder', fixture.cwd); await click('Start terminal');
      await wait(() => terminals.sessions.get(id)?.status === 'running' && terminals.sessions.get(id)?.token, 'PTY running and attached');
      const process = terminals.sessions.get(id).child.pid;
      await command(id, "export LEETANKI_UI_STATE=preserved; printf '__FIRST_COMMAND__\\n'; stty size");
      await wait(async () => (await text(id)).includes('__FIRST_COMMAND__') && terminals.sessions.get(id).buffer.includes('__FIRST_COMMAND__\r\n'), 'typed command produces terminal output');
      // Maximize and restore keep the same xterm and PTY.
      await js(`window.__terminalNode = document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"] .xterm')`);
      const point = await js(`(() => { const tab = [...document.querySelectorAll('.dv-tab')].find(node => node.textContent.includes(${JSON.stringify(id.slice(-4))})); const r = tab.getBoundingClientRect(); return {x:Math.round(r.x+30),y:Math.round(r.y+15)}; })()`);
      for (const clickCount of [1, 2]) { appView.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount,...point}); appView.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount,...point}); }
      await wait(() => js("[...document.querySelectorAll('button')].some(node => node.textContent.trim() === 'Restore panes')"), 'maximize terminal');
      await click('Restore panes'); await pause(150);
      assert(await js(`window.__terminalNode === document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"] .xterm')`) && terminals.sessions.get(id).child.pid === process, 'maximize must preserve the terminal and process');
      const move = await js(`(() => { const tab = [...document.querySelectorAll('.dv-tab')].find(node => node.textContent.includes(${JSON.stringify(id.slice(-4))})).getBoundingClientRect(); const target = document.querySelector('[data-study-pane="source"], [data-notes-pane="editor"], [data-practice-pane="problem"]').getBoundingClientRect(); return {x:Math.round(tab.x+30),y:Math.round(tab.y+15),tx:Math.round(target.x+target.width/2),ty:Math.round(target.bottom-20)}; })()`);
      appView.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,x:move.x,y:move.y});
      for (let step=1;step<=20;step++) { appView.webContents.sendInputEvent({type:'mouseMove',x:Math.round(move.x+(move.tx-move.x)*step/20),y:Math.round(move.y+(move.ty-move.y)*step/20),movementX:1,movementY:1}); await pause(10); }
      appView.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,x:move.tx,y:move.ty}); await pause(200);
      assert(await js(`window.__terminalNode === document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"] .xterm')`) && terminals.sessions.get(id).child.pid === process, 'dragging must preserve terminal DOM and process');
      await closeTab(id); await wait(() => js(`!document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"]')`), 'closing pane');
      assert(terminals.sessions.get(id).status === 'running' && terminals.sessions.get(id).child.pid === process, 'closing pane must retain its shell');
      await click('↻ Sessions'); await wait(() => js(`!!document.querySelector('[aria-label="Terminal sessions"] option[value="'+${JSON.stringify(id)}+'"]')`), 'closed session listed');
      await select('Terminal sessions', id);
      await wait(() => js(`!!document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"] .xterm-helper-textarea')`), 'reopened terminal');
      await wait(() => !!terminals.sessions.get(id).token, 'reopened viewer attached');
      await command(id, "printf '__RESTORED_%s__\\n' \"$LEETANKI_UI_STATE\"");
      await wait(async () => (await text(id)).includes('__RESTORED_preserved__'), 'shell environment survives closing pane');
      await writeFile('/tmp/leetanki-terminal-panes.png', (await appView.webContents.capturePage()).toPNG());
      await js('window.__terminalReload = true'); appView.webContents.reload();
      await wait(() => js(`!window.__terminalReload && !!document.querySelector('[data-terminal-pane="'+${JSON.stringify(id)}+'"] .xterm-helper-textarea')`), 'terminal layout reload');
      await wait(async () => (await text(id)).includes('__RESTORED_preserved__'), 'terminal scrollback restored');
      assert(terminals.sessions.get(id).child.pid === process, 'app reload must retain the PTY process');
      await click('Stop terminal'); await wait(() => terminals.sessions.get(id).status === 'stopped', 'explicit stop ends process');
    }
    // Herdr attaches to its own isolated persistent session, with no coding agent started.
    await js("document.querySelector('[data-workspace-toolbar] button[aria-controls]').click()");
    await select('Pane content', 'new:herdr'); await click('＋ Add pane');
    await wait(() => js("!!document.querySelector('[aria-label=\"Herdr session name\"]')"), 'Herdr pane');
    herdrId = await idOf();
    await fill('Terminal folder', fixture.cwd); await fill('Herdr session name', fixture.herdrSession);
    await wait(() => js("![...document.querySelectorAll('button')].find(node => node.textContent === 'Attach / create Herdr session')?.disabled"), 'Herdr ready');
    await click('Attach / create Herdr session');
    await wait(async () => (await terminals.herdrSessions()).some(session => session.name === fixture.herdrSession && session.running), 'Herdr server running');
    await wait(() => js(`document.querySelector('[data-terminal-pane="'+${JSON.stringify(herdrId)}+'"] .xterm-rows')?.textContent.split('').filter(character => character.trim()).length > 60`), 'Herdr TUI renders');
    await appView.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await pause(200);
    await writeFile('/tmp/leetanki-herdr-screen.txt', await js(`document.querySelector('[data-terminal-pane="'+${JSON.stringify(herdrId)}+'"] .xterm-rows').textContent`));
    await writeFile('/tmp/leetanki-herdr-pane.png', (await appView.webContents.capturePage()).toPNG());
    await click('Detach Herdr'); await wait(() => terminals.sessions.get(herdrId).status === 'stopped', 'Herdr client detaches');
    assert((await terminals.herdrSessions()).some(session => session.name === fixture.herdrSession && session.running), 'detaching must preserve named Herdr session');
    await click('Attach / create Herdr session'); await wait(() => terminals.sessions.get(herdrId).status === 'running', 'reattach Herdr');
    await wait(() => js("![...document.querySelectorAll('button')].find(node => node.textContent.trim() === 'Stop Herdr session')?.disabled"), 'Herdr start action finished');
    await click('Stop Herdr session'); await wait(async () => !(await terminals.herdrSessions()).some(session => session.name === fixture.herdrSession && session.running), 'explicit Herdr stop');
    const remote = [...tabs.values()][0]?.view.webContents;
    assert(await remote.executeJavaScript("typeof window.workspaceTerminal === 'undefined' && typeof window.workspaceProjectFiles === 'undefined'"), 'remote browser has no terminal or project file bridge');
  } finally { if (herdrId) try { await terminals.stopHerdr(herdrId); } catch {} }
}

import { writeFile } from 'node:fs/promises';
export async function videoWorkspaceSmoke({ shell, appView, origin, fixture }) {
  shell.setMinimumSize(0, 0); shell.setSize(1600, 1000); shell.show(); shell.focus(); const contents = appView.webContents;
  const js = async expression => {
    const result = await contents.executeJavaScript(`(async () => { try { return { ok: true, value: await eval(${JSON.stringify(expression)}) }; } catch (error) { return { ok: false, error: String(error) }; } })()`);
    if (!result.ok) throw new Error(`Video smoke expression failed: ${expression}: ${result.error}`);
    return result.value;
  };
  const wait = async expression => { const end = Date.now() + 15000; while (Date.now() < end) { if (await js(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } await writeFile('/tmp/leetanki-video-failed.png', (await contents.capturePage()).toPNG()); throw new Error(`Video workspace did not settle: ${expression}`); };
  const click = selector => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  if ((await shell.webContents.executeJavaScript('window.desktop.state()')).visible) await shell.webContents.executeJavaScript("window.desktop.command({ type: 'toggle' })");
  // Deterministic player adapter: no third-party video, cookies or network needed for save/seek checks.
  contents.debugger.attach('1.3');
  await contents.debugger.sendCommand('Page.enable');
  await contents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__videoFixture = { seconds: 454, videoId: 'dQw4w9WgXcQ', rate: 1, instances: 0, videos: ['dQw4w9WgXcQ','second12345','third123456'], index: 0, queue: [] };
    window.YT = { Player: class {
      constructor(element, config) { this.element = element; this.config = config; window.__videoFixture.instances++; if (config.playerVars.list) window.__videoFixture.queue = window.__videoFixture.videos; element.style.cssText = 'height:100%;display:grid;place-items:center;background:radial-gradient(ellipse at center,#1c2040,#10121f);color:#aeb4c8;font:16px system-ui'; element.textContent = 'Video player · isolated API fixture'; if (config.playerVars.list) { for (const [label, action] of [['Fixture native next', () => this.nextVideo()], ['Fixture native previous', () => this.previousVideo()]]) { const button = document.createElement('button'); button.setAttribute('aria-label', label); button.textContent=label; button.onclick=action; element.appendChild(button); } } queueMicrotask(() => { config.events.onReady(); config.events.onStateChange(); }); }
      getCurrentTime() { return window.__videoFixture.seconds; } getDuration() { return 876; }
      getVideoData() { return { video_id: window.__videoFixture.videoId }; }
      seekTo(seconds) { window.__videoFixture.seconds = seconds; this.config.events.onStateChange(); }
      cueVideoById(value) { window.__videoFixture.queue=[]; window.__videoFixture.videoId = value.videoId; this.seekTo(value.startSeconds); }
      loadVideoById(value) { this.cueVideoById(value); } playVideo() { this.config.events.onStateChange(); }
      getPlaylist() { return window.__videoFixture.queue; } getPlaylistIndex() { return window.__videoFixture.index; }
      cuePlaylist(value) { const state = window.__videoFixture; state.queue = state.videos; state.index=value.index; state.videoId=state.queue[state.index]; this.seekTo(value.startSeconds); }
      loadPlaylist(value) { this.cuePlaylist(value); }
      nextVideo() { const state=window.__videoFixture; if (state.index < state.queue.length-1) { state.index++; state.videoId=state.queue[state.index]; this.seekTo(0); } }
      previousVideo() { const state=window.__videoFixture; if (state.index > 0 && state.queue.length) { state.index--; state.videoId=state.queue[state.index]; this.seekTo(0); } }
      getAvailablePlaybackRates() { return [0.5,1,1.5,2]; } getPlaybackRate() { return window.__videoFixture.rate; }
      setPlaybackRate(rate) { window.__videoFixture.rate = rate; } destroy() { this.element.remove(); }
    } };
  ` });
  await contents.loadURL(`${origin}/study/${fixture.video}?unit=${fixture.unit}&t=454&video=dQw4w9WgXcQ`);
  await wait("!!window.__videoFixture && !!document.querySelector('[data-video-workspace]') && !!document.querySelector('[aria-label=\"Forward 10 seconds\"]') && !document.querySelector('[aria-label=\"Forward 10 seconds\"]').disabled && document.querySelectorAll('[aria-label=\"Video markers\"] a').length === 2");
  if (fixture.playlist) {
    await wait("document.querySelector('[aria-label=\"Playlist navigation\"]')?.textContent.includes('1 / 3')");
    await click('[aria-label="Next video in playlist"]');
    await wait("window.__videoFixture.videoId === 'second12345' && document.querySelector('[aria-label=\"Playlist navigation\"]').textContent.includes('2 / 3')");
    await click('[aria-label="Previous video in playlist"]');
    await wait("window.__videoFixture.videoId === 'dQw4w9WgXcQ' && window.__videoFixture.queue.length === 3");
    await click('[aria-label="Fixture native next"]');
    await wait("window.__videoFixture.videoId === 'second12345'");
    await new Promise(resolve => setTimeout(resolve, 1500));
    await contents.loadURL(`${origin}/study/${fixture.video}?unit=${fixture.unit}`);
    await wait("window.__videoFixture.videoId === 'second12345' && window.__videoFixture.queue.length === 3 && !document.querySelector('[aria-label=\"Previous video in playlist\"]').disabled");
    await click('[aria-label="Fixture native previous"]');
    await wait("window.__videoFixture.videoId === 'dQw4w9WgXcQ' && window.__videoFixture.queue.length === 3");
  }
  if (fixture.panes) {
    const result = await (await import('./study-panes-smoke.mjs')).studyPanesSmoke({ contents, shell, fixture, js, wait, click, appBounds: () => appView.getBounds() });
    contents.debugger.detach(); return result;
  }
  await click('#pdf-notebook-notes-tab');
  await wait("!document.querySelector('[aria-label=\"Write a note at this moment\"]')?.disabled");
  await js("Array.from(document.querySelectorAll('[aria-label=\"Video markers\"] a')).find(a => a.textContent.includes('3:12')).click()");
  await wait('window.__videoFixture.seconds === 192 && window.__videoFixture.instances === 1');
  await click('[aria-label="Forward 10 seconds"]'); await wait('window.__videoFixture.seconds === 202');
  await js("const select = document.querySelector('[aria-label=\"Playback speed\"]'); select.value='1.5'; select.dispatchEvent(new Event('change', {bubbles:true}))");
  await wait('window.__videoFixture.rate === 1.5');
  await js("Array.from(document.querySelectorAll('button')).find(button => button.textContent.startsWith('Note at ')).click()");
  await wait("document.activeElement?.getAttribute('aria-label') === 'Write a note at this moment'");
  contents.focus(); await contents.insertText('Replicas need to agree on how messages are ordered.');
  await contents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter', modifiers: ['control'] }); await contents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter', modifiers: ['control'] });
  await wait("document.querySelectorAll('[data-pdf-note]').length === 3 && document.querySelector('[aria-label=\"Write a note at this moment\"]').value === '' && document.querySelectorAll('[aria-label=\"Video markers\"] a').length === 3");
  await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await writeFile('/tmp/leetanki-video-workspace.png', (await contents.capturePage()).toPNG());
  await js("Array.from(document.querySelectorAll('button')).find(button => button.textContent.startsWith('Block') && button.querySelector('kbd')).click()");
  await wait("document.querySelector('#pdf-notebook-blocks-tab').getAttribute('aria-selected') === 'true' && document.querySelectorAll('[data-journal-block-id]').length === 4");
  await click('#pdf-notebook-cards-tab'); await wait("!document.querySelector('#pdf-notebook-cards-panel').hidden");
  await click('#pdf-notebook-notes-tab');
  await js("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Mark done & next').click()");
  await wait(`location.search.includes('unit=${fixture.next}')`);
  shell.setSize(480, 1000); await wait('window.innerWidth <= 480');
  if (!await js('document.documentElement.scrollWidth <= window.innerWidth + 1')) throw new Error('Video workspace overflows on mobile.');
  await writeFile('/tmp/leetanki-video-workspace-mobile.png', (await contents.capturePage()).toPNG());
  contents.debugger.detach();
  return { adapterFixture: true, exactTimestampSave: true, markerSeekWithoutRemount: true, transport: true, speed: true, timestampBlocks: true, cardsTab: true, completeNext: true, mobile: true };
}

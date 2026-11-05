import { spawn } from 'node:child_process';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
const root = process.cwd();
if (!process.env.KNOWLEDGE_ISOLATED_DB) throw new Error('Run documentation checks only with a disposable database.');
const build = JSON.parse(await readFile(`${root}/.desktop-builds/current.json`, 'utf8')).build;
const profile = await mkdtemp('/tmp/leetanki-docs-browser-');
let browser, socket, serverLog = '', browserLog = '';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3353', '--hostname', '127.0.0.1'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_BUILD: build }, stdio: ['ignore', 'pipe', 'pipe'] });
const serverExit = once(server, 'exit'); server.stdout.on('data', value => serverLog += value); server.stderr.on('data', value => serverLog += value);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label = 'documentation UI') { const end = Date.now() + 20000; while (Date.now() < end) { try { const result = await check(); if (result) return result; } catch (error) { if (!/Execution context was destroyed|Cannot find context/.test(error.message)) throw error; } await pause(50); } throw new Error(`Timed out: ${label}; ${serverLog.slice(-400)} ${browserLog.slice(-200)}`); }
let send, evaluate;
try {
  await until(() => serverLog.includes('Ready in'), 'server startup');
  browser = spawn('/usr/bin/google-chrome-stable', ['--headless=new', '--disable-gpu', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1600,1100', 'http://127.0.0.1:3353/docs'], { stdio: ['ignore', 'ignore', 'pipe'] });
  browser.stderr.on('data', value => browserLog += value);
  const match = await until(() => browserLog.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/), 'browser startup');
  const targets = await fetch(`http://127.0.0.1:${match[1]}/json/list`).then(response => response.json());
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl); await once(socket, 'open');
  let sequence = 0; const pending = new Map();
  socket.addEventListener('message', event => { const data = JSON.parse(event.data); if (data.id && pending.has(data.id)) { const result = pending.get(data.id); pending.delete(data.id); if (data.error) result.reject(new Error(data.error.message)); else result.resolve(data.result); } });
  send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(new Error(`Browser command timeout: ${method}`)); }, 15000); pending.set(id, { resolve: result => { clearTimeout(timer); resolve(result); }, reject: error => { clearTimeout(timer); reject(error); } }); socket.send(JSON.stringify({ id, method, params })); });
  evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const search = value => evaluate(`(() => { const node = document.querySelector('[aria-label="Search documentation"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(node,${JSON.stringify(value)}); node.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  const screenshot = async name => { const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(`/tmp/leetanki-docs-${name}.png`, Buffer.from(result.data, 'base64')); };
  await until(() => evaluate("!!document.querySelector('[data-doc-article=overview]')"));
  assert(await evaluate("document.querySelector('h1').textContent === 'What is LeetAnki?' && document.querySelectorAll('[aria-label=\"User guides\"] a').length === 17"), 'Overview and complete guide navigation should render');
  assert(await evaluate("!!document.querySelector('[data-app-nav] a[href=\"/docs\"][aria-current=page]')"), 'Docs should be in main navigation');
  assert(await evaluate("document.querySelector('[href=\"#docs-article-content\"]').getBoundingClientRect().bottom < 0"), 'The skip link should stay hidden until focused');
  const routes = await evaluate("[...document.querySelectorAll('[aria-label=\"User guides\"] a')].map(node => node.getAttribute('href'))");
  for (const route of routes) {
    const page = await fetch(`http://127.0.0.1:3353${route}`); const html = await page.text();
    assert(page.status === 200 && html.includes('data-doc-article='), `Guide should load directly: ${route}`);
  }
  assert((await fetch('http://127.0.0.1:3353/docs/missing-guide')).status === 404, 'Unknown guides should return 404');
  await screenshot('desktop');
  await search('How do I delete a note?');
  await until(() => evaluate("document.querySelector('[aria-label=\"Documentation search results\"] a')?.getAttribute('href') === '/docs/notes#delete-and-recover'"));
  await click('[aria-label="Documentation search results"] a');
  await until(() => evaluate("location.pathname === '/docs/notes' && !!document.querySelector('#delete-and-recover')"));
  await until(() => evaluate("location.hash === '#delete-and-recover' && document.querySelector('#delete-and-recover').getBoundingClientRect().top > -10 && document.querySelector('#delete-and-recover').getBoundingClientRect().top < innerHeight - 60"), 'search should navigate to the visible section');
  await search('Google Sheets'); await until(() => evaluate("document.querySelector('[aria-label=\"Documentation search results\"] a')?.getAttribute('href') === '/docs/study#edit-google-docs-and-sheets'"));
  await click('[aria-label="Documentation search results"] a');
  await until(() => evaluate("location.pathname === '/docs/study' && !!document.querySelector('#edit-google-docs-and-sheets')"));
  const validOutline = await evaluate("[...document.querySelectorAll('[aria-label=\"On this page\"] nav a')].every(link => document.getElementById(link.hash.slice(1)))");
  assert(validOutline, 'Every outline link should target a rendered heading');
  await search('unfindablephantomfeature'); await until(() => evaluate("document.querySelector('[aria-label=\"Documentation search results\"] [role=status]')?.textContent === 'No guides found'"));
  await evaluate("document.querySelector('[aria-label=\"Search documentation\"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await until(() => evaluate("!document.querySelector('[aria-label=\"Search documentation\"]').value"));
  for (const width of [900, 768, 390]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await pause(100);
    assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `Docs must fit the ${width}px viewport`);
    if (width === 390) {
      await click('[aria-controls="docs-guide-menu"]');
      assert(await evaluate("getComputedStyle(document.querySelector('[aria-label=\"User guides\"]')).display !== 'none'"), 'Mobile guide navigation should expand');
      await click('[aria-label="User guides"] a[href="/docs/terminals-and-herdr"]');
      await until(() => evaluate("!!document.querySelector('[data-doc-article=terminals-and-herdr]')"));
      assert(await evaluate("document.querySelector('[aria-controls=\"docs-guide-menu\"]').getAttribute('aria-expanded') === 'false'"), 'Selecting a guide should close the mobile menu');
      await click('[aria-label="More navigation"]');
      assert(await evaluate("document.querySelector('#more-navigation').open && !!document.querySelector('#more-navigation a[href=\"/docs\"]')"), 'Docs should be available in mobile More navigation');
      await click('#more-navigation a[href="/docs"]'); await until(() => evaluate("!!document.querySelector('[data-doc-article=overview]')"));
      await screenshot('mobile');
    }
  }
  console.log('Documentation browser checks passed: guides, search, anchors, desktop/mobile navigation, and responsive layout.');
} catch (error) {
  if (send) try { const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile('/tmp/leetanki-docs-failure.png', Buffer.from(result.data, 'base64')); } catch {}
  throw error;
} finally {
  socket?.close(); if (browser && browser.exitCode === null) { browser.kill('SIGTERM'); await once(browser, 'exit'); }
  if (server.exitCode === null) server.kill('SIGTERM'); await serverExit;
  await rm(profile, { recursive: true, force: true });
}

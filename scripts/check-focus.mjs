import { spawn } from 'node:child_process';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
const root = process.cwd();
if (!process.env.KNOWLEDGE_ISOLATED_DB) throw new Error('Run Focus checks only with a disposable database.');
const build = JSON.parse(await readFile(`${root}/.desktop-builds/current.json`, 'utf8')).build;
const profile = await mkdtemp('/tmp/leetanki-focus-browser-');
let browser, socket, serverLog = '', browserLog = '';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3356', '--hostname', '127.0.0.1'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_BUILD: build }, stdio: ['ignore', 'pipe', 'pipe'] });
const serverExit = once(server, 'exit'); server.stdout.on('data', value => serverLog += value); server.stderr.on('data', value => serverLog += value);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label = 'Focus UI') { const end = Date.now() + 20000; while (Date.now() < end) { try { const result = await check(); if (result) return result; } catch (error) { if (!/Execution context was destroyed|Cannot find context/.test(error.message)) throw error; } await pause(50); } throw new Error(`Timed out: ${label}; ${serverLog.slice(-400)} ${browserLog.slice(-200)}`); }
let send, evaluate;
try {
  await until(() => serverLog.includes('Ready in'), 'server startup');
  browser = spawn('/usr/bin/google-chrome-stable', ['--headless=new', '--disable-gpu', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1600,1100', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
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
  const screenshot = async name => { const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(`/tmp/leetanki-focus-${name}.png`, Buffer.from(result.data, 'base64')); };

  socket.addEventListener('message', event => { const message = JSON.parse(event.data); if (message.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true }); });
  await send('Page.enable');
  await send('Browser.grantPermissions', { origin: 'http://127.0.0.1:3356', permissions: ['notifications'] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__focusNotifications=[]; window.Notification=new Proxy(Notification,{construct(target,args){window.__focusNotifications.push(args[0]);return Reflect.construct(target,args);}});` });
  await send('Page.navigate', { url: 'http://127.0.0.1:3356/focus' });
  const text = () => evaluate('document.querySelector("[data-focus-page]")?.textContent || ""');
  const button = label => evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(n=>n.textContent.trim()===${JSON.stringify(label)}); if(!b) throw new Error('Missing '+${JSON.stringify(label)}); b.click(); })()`);
  const input = (selector, value) => evaluate(`(() => { const n=document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(n.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(n,${JSON.stringify(value)}); n.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await until(async () => (await text()).includes('Ready for your next focus'), 'expired break recovers');
  await until(() => evaluate('window.__focusNotifications?.includes("Break countdown finished")'), 'break notification');
  assert(!(await text()).includes('Focus time'), 'Daytime totals must be absent');
  const hidden = await evaluate('fetch("/api/focus").then(r=>r.json())');
  assert(hidden.history===null && hidden.day.summary===null && !JSON.stringify(hidden.day.latest).includes('seconds'), 'Server projection hides completed statistics');
  await button('history · locked'); assert((await text()).includes('Keep your attention'), 'History locked before finishing'); await button('Back to today');
  await evaluate(`window.__focusRequests=[]; const originalFetch=window.fetch; window.fetch=async (...args)=>{ const r=await originalFetch(...args); if(args[1]?.method==='POST') window.__focusRequests.push({url:args[0],body:args[1].body,status:r.status,result:await r.clone().text()}); return r; }; document.addEventListener('submit',()=>{window.__focusSubmits=(window.__focusSubmits||0)+1});`);
  await input('[aria-label="New task"]', 'Build a useful feature'); await button('Add task');
  await until(async () => (await text()).includes('Save title'), 'task saved');
  await input('input[name=objective]', 'Implement the state machine'); await button('Start Focus');
  await until(async () => (await text()).includes('Focus in progress'), 'focus starts');
  assert(!(await text()).includes('Focus time') && !await evaluate('!!document.querySelector("[role=timer]")'), 'No focus timer or accumulated time');
  await screenshot('working');
  await click('[data-app-nav] a[href="/notes"]');
  await until(() => evaluate('!!document.querySelector("[data-focus-control]")'), 'global session bar');
  assert(await evaluate('document.querySelector("[data-focus-control]").innerText.includes("Implement the state machine")'), 'Objective follows navigation');
  await button('End Focus'); await until(() => evaluate('document.querySelector("[data-focus-control]").innerText.includes("Break")'), 'bar ends focus');
  await click('[data-focus-control] a[href="/focus"]'); await until(() => evaluate('!!document.querySelector("[role=timer]")'), 'break countdown');
  await input('input[name=minutes]', '3'); await button('Set'); await until(() => evaluate('document.querySelector("[role=timer]").textContent.startsWith("2:") || document.querySelector("[role=timer]").textContent==="3:00"'), 'adjust break');
  await input('input[name=title]', 'State machine implemented'); await input('textarea[name=note]', 'Handled break deadlines and concurrency.'); await button('Save session');
  await until(async () => (await text()).includes('Saved'), 'completion note saves');
  await button('Prepare next focus'); await until(async () => (await text()).includes('Ready for your next focus'), 'break can be ended early when next focus starts');
  assert(await evaluate('fetch("/api/focus").then(r=>r.json()).then(v=>v.day.active?.kind==="break" && v.day.summary===null)'), 'preparing focus keeps recording actual break');
  await button('I’m Done for Today');
  await until(() => evaluate('!!document.querySelector("[data-focus-summary]")'), 'end of day reveals summary');
  assert((await text()).includes('State machine implemented') && (await text()).includes('Handled break deadlines'), 'Accomplishments appear alongside time');
  await input('[aria-label="Daily accomplishment note"]', 'Shipped a useful feature.'); await button('Save reflection'); await until(async () => (await text()).includes('Saved'), 'daily reflection');
  const plan = 'Review the state machine\nSketch the API';
  await input('#next-workday-tasks', plan);
  await button('Save tasks');
  await until(() => evaluate('fetch("/api/focus").then(r => r.json()).then(v => v.day.nextTaskTitles?.length === 2)'), 'next workday tasks save');
  await screenshot('review');
  await button('Explore history & trends');
  await until(async () => (await text()).includes('History & trends'), 'history unlocks');
  const unlocked=await evaluate('fetch("/api/focus").then(r=>r.json())'); assert(unlocked.history.length===1 && unlocked.day.summary.sessions===2 && unlocked.day.summary.breakSeconds>=11*60, 'Summary counts and history persist');
  await send('Page.reload'); await until(async () => (await text()).includes('Your day, in review'), 'finished day survives reload');
  assert(await evaluate(`document.querySelector('[aria-label="Daily accomplishment note"]').value === 'Shipped a useful feature.'`), 'Daily note survives reload');
  assert(await evaluate(`document.querySelector('#next-workday-tasks').value === ${JSON.stringify(plan)}`), 'Next workday plan survives reload');
  for(const width of [900,390]) { await send('Emulation.setDeviceMetricsOverride',{width,height:950,deviceScaleFactor:1,mobile:false}); await pause(200); assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'), `Focus fits ${width}px`); }
  await screenshot('mobile');
  await button('Resume today'); await until(async () => (await text()).includes('I’m Done for Today'), 'resume hides summary');
  assert(!(await text()).includes('Focus time') && !await evaluate('!!document.querySelector("[data-focus-summary]")'), 'Resume hides all statistics');
  console.log('Focus browser checks passed: notifications, tasks, session flow, break countdown, persistence, hidden statistics, review and responsive layout.');
} catch (error) {
  if (evaluate) console.error('Focus failure details', await evaluate(`JSON.stringify({requests:window.__focusRequests,submits:window.__focusSubmits,forms:[...document.forms].map(f=>({valid:f.checkValidity(),fields:[...f.elements].map(n=>({name:n.name,value:n.value,disabled:n.disabled,type:n.type}))}))})`).catch(()=>''));
  if (send) try { const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile('/tmp/leetanki-focus-failure.png', Buffer.from(result.data, 'base64')); } catch {}
  throw error;
} finally {
  socket?.close(); if (browser && browser.exitCode === null) { browser.kill('SIGTERM'); await once(browser, 'exit'); }
  if (server.exitCode === null) server.kill('SIGTERM'); await serverExit;
  await rm(profile, { recursive: true, force: true });
}

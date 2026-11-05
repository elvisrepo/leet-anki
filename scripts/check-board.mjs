import { spawn } from 'node:child_process';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
const root = process.cwd();
if (!process.env.KNOWLEDGE_ISOLATED_DB) throw new Error('Run Board checks only with a disposable database.');
const build = JSON.parse(await readFile(`${root}/.desktop-builds/current.json`, 'utf8')).build;
const profile = await mkdtemp('/tmp/leetanki-board-browser-');
let browser, socket, serverLog = '', browserLog = '';
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', '3357', '--hostname', '127.0.0.1'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_BUILD: build }, stdio: ['ignore', 'pipe', 'pipe'] });
const serverExit = once(server, 'exit'); server.stdout.on('data', value => serverLog += value); server.stderr.on('data', value => serverLog += value);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label = 'Board UI') { const end = Date.now() + 20000; while (Date.now() < end) { try { const result = await check(); if (result) return result; } catch (error) { if (!/Execution context was destroyed|Cannot find context/.test(error.message)) throw error; } await pause(50); } throw new Error(`Timed out: ${label}; ${serverLog.slice(-400)} ${browserLog.slice(-200)}`); }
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
  const screenshot = async name => { const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(`/tmp/leetanki-board-${name}.png`, Buffer.from(result.data, 'base64')); };


  await send('Page.enable');
  await send('Page.navigate',{url:'http://127.0.0.1:3357/board'});
  const text = () => evaluate('document.querySelector("[data-planning-page]")?.textContent || ""');
  const button = (label, scope='document') => evaluate(`(() => { const root=${scope}; const b=[...root.querySelectorAll('button')].find(n=>n.textContent.trim()===${JSON.stringify(label)}); if(!b) throw new Error('Missing '+${JSON.stringify(label)}); b.click(); })()`);
  const input = (selector,value) => evaluate(`(() => { const n=document.querySelector(${JSON.stringify(selector)}); const proto=n.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:n.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(n,${JSON.stringify(value)}); n.dispatchEvent(new Event(n.tagName==='SELECT'?'change':'input',{bubbles:true})); })()`);
  const board = () => evaluate('fetch("/api/board").then(r=>r.json()).then(v=>v.board)');
  const dialog = () => evaluate('!!document.querySelector("[data-planning-dialog]")');
  await until(() => evaluate('document.querySelectorAll("[data-planning-column]").length===4'), 'four board columns');
  await button('New project'); await until(dialog);
  await input('[aria-label="Project name"]','Ship authentication'); await input('[aria-label="Project objective"]','A reliable sign-in flow with useful documentation.');
  await input('[aria-label="Project stage"]','active'); await input('[aria-label="Project target date"]','2027-02-01'); await button('Save project'); await until(async()=>!await dialog(),'project saves');
  await button('New task'); await until(dialog);
  await input('[aria-label="Task title"]','Build auth'); await input('[aria-label="Task description"]','Implement login and recovery.');
  const projectId=(await board()).projects[0].id;
  await input('[aria-label="Task project"]',projectId); await input('[aria-label="Task priority"]','high'); await input('[aria-label="Task due date"]','2027-01-20');
  await input('[aria-label="New checklist item"]','Handle expired tokens'); await button('Add');
  await input('[aria-label="Link label"]','Auth notes'); await input('[aria-label="Task link address"]',`http://127.0.0.1:3357/notes/${process.env.BOARD_NOTE}`); await button('Add link');
  await button('Save task'); await until(async()=>!await dialog(),'task saves');
  let saved=await board(); const root=saved.tasks[0]; assert(root.links[0].href===`/notes/${process.env.BOARD_NOTE}` && root.checklist.length===1,'Links and checklist persist');
  await button('Build auth'); await until(dialog); await button('New subtask'); await until(()=>evaluate('document.querySelector("[data-planning-dialog]").getAttribute("aria-label")==="New subtask"'));
  await input('[aria-label="Task title"]','Draw sign-in diagram'); await button('Save task'); await until(async()=>!await dialog());
  saved=await board(); const child=saved.tasks.find(t=>t.parentId===root.id); assert(child && child.projectId===projectId,'Subtasks inherit project');
  await evaluate(`(() => { const card=document.querySelector('[data-planning-task="${root.id}"]'), column=document.querySelector('[data-planning-column="ready"]'), dataTransfer=new DataTransfer(); dataTransfer.setData('application/x-leetanki-task','${root.id}'); card.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer})); column.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer})); column.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer})); })()`);
  await until(async()=>(await board()).tasks.find(t=>t.id===root.id).status==='ready','drag across columns');
  await input(`[aria-label="Move Build auth"]`,'in_progress');
  await until(async()=>(await board()).tasks.find(t=>t.id===root.id).status==='in_progress','accessible status move');
  await evaluate(`(() => {const from=document.querySelector('[data-planning-task="${child.id}"]'),target=document.querySelector('[data-planning-task="${root.id}"]'),dataTransfer=new DataTransfer();dataTransfer.setData('application/x-leetanki-task','${child.id}');from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer}));target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer}));})()`);
  await until(async()=>{const b=await board();return b.tasks[0].id===child.id && b.tasks[0].status==='in_progress';},'card reordering');

  await button('Build auth'); await until(dialog); await input('[aria-label="Task title"]','My unsaved draft');
  await evaluate(`(async()=>{const current=await fetch('/api/board').then(r=>r.json()),task=current.board.tasks.find(t=>t.id==='${root.id}');const response=await fetch('/api/board',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:current.board.revision,command:{...task,type:'task-save',expectedVersion:task.version,title:'Concurrent edit'}})});if(!response.ok)throw new Error(await response.text());window.dispatchEvent(new Event('focus'));})()`);
  await until(()=>evaluate(`document.querySelector('[data-planning-task="${root.id}"]').textContent.includes('Concurrent edit')`),'concurrent edit refreshes board');
  await button('Save task'); await until(()=>evaluate(`document.querySelector('[data-planning-dialog] [role=alert]')?.textContent.includes('changed')`),'stale editor blocks overwrite');
  assert(await evaluate(`document.querySelector('[aria-label="Task title"]').value==='My unsaved draft'`),'conflict preserves draft');
  assert((await board()).tasks.find(t=>t.id===root.id).title==='Concurrent edit','saved version is preserved');
  await click('[aria-label="Close editor"]'); await until(async()=>!await dialog());
  await button('Concurrent edit'); await until(dialog); await input('[aria-label="Task title"]','Build auth'); await button('Save task'); await until(async()=>!await dialog());
  await screenshot('kanban');
  await until(()=>evaluate(`![...document.querySelector('[data-planning-task="${root.id}"]').querySelectorAll('button')].find(b=>b.textContent==='Plan today').disabled`),'Focus ready for planning');
  await button('Plan today',`document.querySelector('[data-planning-task="${root.id}"]')`);
  await until(async()=>(await text()).includes('Planned today ✓'),'planned task links to Focus');
  await click('[data-app-nav] a[href="/focus"]'); await until(()=>evaluate(`!!document.querySelector('[aria-label="Complete Build auth"]')`),'linked Focus task');
  assert(await evaluate(`document.querySelector('a[href="/board?task=${root.id}"]').textContent.includes('Board task')`),'Focus backlink');
  await click('[aria-label="Complete Build auth"]'); await until(async()=>(await board()).tasks.find(t=>t.id===root.id).status==='done','explicit completion updates Board');
  assert(await evaluate('fetch("/api/focus").then(r=>r.json()).then(v=>v.history===null && v.day.summary===null)'),'Board integration preserves hidden Focus statistics');
  await click(`a[href="/board?task=${root.id}"]`); await until(dialog,'task deep link');
  assert(await evaluate(`document.querySelector('[aria-label="Task status"]').value==='done'`),'deep link opens current task status'); await click('[aria-label="Close editor"]'); await until(async()=>!await dialog());
  await button('Build auth'); await until(dialog); await button('Archive task & subtasks'); await until(async()=>!await dialog());
  await until(()=>evaluate('document.querySelectorAll("[data-planning-task]").length===0'),'archive hides descendants');
  await click('[aria-label="Show archived"]'); await until(()=>evaluate('document.querySelectorAll("[data-planning-task]").length===2'),'show archived');
  await button('Build auth'); await until(dialog); await button('Restore task & subtasks'); await until(async()=>!await dialog());
  await click('[aria-label="Show archived"]');
  await button('Roadmap'); await until(async()=>(await text()).includes('The project roadmap')); await button('Ship authentication'); await until(dialog); await button('Archive project'); await until(async()=>!await dialog());
  assert(!(await text()).includes('Open tasks →'),'archived project hidden'); await click('[aria-label="Show archived"]'); await button('Ship authentication'); await until(dialog); await button('Restore project'); await until(async()=>!await dialog());
  await button('List'); await input('[aria-label="Search board"]','diagram'); await until(()=>evaluate('document.querySelectorAll("[data-planning-task]").length===1'),'search filters tasks');
  await input('[aria-label="Search board"]',''); await input('[aria-label="Filter priority"]','high'); await until(()=>evaluate('document.querySelectorAll("[data-planning-task]").length===1'),'priority filter');
  await input('[aria-label="Filter priority"]','all'); await input('[aria-label="Sort tasks"]','due'); await screenshot('list');
  await send('Page.reload'); await until(()=>evaluate('document.querySelectorAll("[data-planning-task]").length===2'),'reload restores board data');
  saved=await board(); assert(saved.tasks.find(t=>t.id===root.id).links[0].label==='Auth notes','task links survive reload');
  for(const width of [900,390]) { await send('Emulation.setDeviceMetricsOverride',{width,height:950,deviceScaleFactor:1,mobile:false}); await pause(200); assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),`Board fits ${width}px`); }
  await button('Build auth'); await until(dialog); assert(await evaluate('document.querySelector("[data-planning-dialog]").getBoundingClientRect().right<=innerWidth+1'),'mobile task editor fits'); await screenshot('mobile');
  console.log('Board browser checks passed: projects, tasks, checklists, links, subtasks, drag and keyboard moves, Focus planning, archive/restore, search, reload and mobile layout.');
} catch (error) {
  if(evaluate) console.error('Board UI', await evaluate('document.body.innerText.slice(0,4500)').catch(()=>''));
  if (send) try { const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile('/tmp/leetanki-board-failure.png', Buffer.from(result.data, 'base64')); } catch {}
  throw error;
} finally {
  socket?.close(); if (browser && browser.exitCode === null) { browser.kill('SIGTERM'); await once(browser, 'exit'); }
  if (server.exitCode === null) server.kill('SIGTERM'); await serverExit;
  await rm(profile, { recursive: true, force: true });
}

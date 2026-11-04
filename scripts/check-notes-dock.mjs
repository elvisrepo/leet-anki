import { checkCompactPanes, checkCompactStartup } from './check-compact-panes.mjs';
import { checkPaneFocus } from './check-pane-focus.mjs';
import {spawn} from 'node:child_process';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {once} from 'node:events';
const root=process.cwd();
const release=JSON.parse(await readFile(`${root}/.desktop-builds/current.json`,'utf8')).build;
if(!process.env.KNOWLEDGE_ISOLATED_DB) throw new Error('Run only in a disposable database.');
const profile=await mkdtemp('/tmp/leetanki-notes-dock-');
let browser,ws,debugScreen,serverLogs='',browserLogs='';
const server=spawn(process.execPath,[`${root}/node_modules/next/dist/bin/next`,'start','--port','3349','--hostname','127.0.0.1'],{cwd:root,env:{...process.env,LEETANKI_DESKTOP_BUILD:release},stdio:['ignore','pipe','pipe']});
const serverExit=once(server,'exit');
server.stdout.on('data',d=>serverLogs+=d);server.stderr.on('data',d=>serverLogs+=d);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,timeout=30000){const deadline=Date.now()+timeout;while(Date.now()<deadline){try{const result=await fn();if(result)return result;}catch(error){if(!/Inspected target navigated|Execution context was destroyed|Cannot find context|Cannot find default execution context/.test(error.message))throw error;}await pause(100);}throw new Error('Timed out waiting for notes: '+serverLogs.slice(-300)+' '+browserLogs.slice(-300));}
try{
 await until(()=>serverLogs.includes('Ready in'));
 browser=spawn('/usr/bin/google-chrome-stable',['--headless=new','--disable-gpu',`--user-data-dir=${profile}`,'--remote-debugging-port=0','--window-size=1920,1080',`http://127.0.0.1:3349/notes/${process.env.DOCK_FIXTURE_NOTE}`],{stdio:['ignore','ignore','pipe']});
 browser.stderr.on('data',d=>browserLogs+=d);
 const match=await until(()=>browserLogs.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/));
 const pages=await fetch(`http://127.0.0.1:${match[1]}/json/list`).then(r=>r.json());
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await once(ws,'open');
 let seq=0;const pending=new Map();
 ws.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.id){const promise=pending.get(data.id);if(!promise)return;pending.delete(data.id);if(data.error)promise.reject(new Error(data.error.message));else promise.resolve(data.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Browser command timed out: '+method));},15000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});ws.send(JSON.stringify({id,method,params}));});
 debugScreen=async()=>{const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/tmp/leetanki-notes-docking-failure.png',Buffer.from(shot.data,'base64'));};
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};

 const exceptions=[];
 ws.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.method==='Runtime.exceptionThrown')exceptions.push(data.params.exceptionDetails.exception?.description||data.params.exceptionDetails.text);});
 await send('Runtime.enable');
 const findButton=text=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
 const click=async text=>{console.log('Click: '+text);const clicked=await evaluate(`(()=>{const b=${findButton(text)};if(!b||b.disabled)return false;b.click();return true;})()`);if(!clicked)throw new Error('Missing button: '+text);};
 const select=async(label,value)=>evaluate(`(()=>{const el=document.querySelector('select[aria-label='+${JSON.stringify(JSON.stringify(label))}+']');if(!el)throw new Error('Missing select');el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const panel=key=>`document.querySelector('[data-notes-pane="${key}"]')`;
 const close=async title=>evaluate(`(()=>{const tab=[...document.querySelectorAll('.dv-tab')].find(e=>e.textContent.trim()===${JSON.stringify(title)});if(!tab)throw new Error('Tab missing: '+${JSON.stringify(title)});tab.querySelector('button[aria-label="Close tab"]').click();})()`);
 const setInput=async(selector,value)=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw new Error('Input missing');Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await until(()=>evaluate(`Boolean(document.querySelector('[data-testid="knowledge-note-editor"]'))&&!document.body.textContent.includes('Checking browser drafts')`));
 await click('Graph');await until(()=>evaluate(`Boolean(document.querySelector('.react-flow'))`));
 await evaluate(`window.__graph=document.querySelector('.react-flow');void 0`);
 await until(()=>evaluate(`Boolean(${panel('editor')}?.querySelector('[data-testid="knowledge-note-editor"]')&&${panel('graph')}?.querySelector('.react-flow'))`));
 await until(()=>evaluate(`window.__graph===${panel('graph')}?.querySelector('.react-flow')&&${panel('graph')}.querySelector('[data-testid="knowledge-graph"]').getBoundingClientRect().height>200&&${panel('explorer')}.getBoundingClientRect().width<310`));
 await evaluate(`${panel('editor')}.querySelector('[aria-label="Edit block 1"]').click()`);
 await until(()=>evaluate(`Boolean(${panel('editor')}?.querySelector('[contenteditable="true"]'))`));
 await evaluate(`(()=>{const e=${panel('editor')}.querySelector('[contenteditable="true"]');window.__editor=e;e.focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand('insertText',false,' Docked note survives');})()`);
 await select('Pane content','properties');await click('＋ Add pane');
 await until(()=>evaluate(`Boolean(${panel('properties')}?.querySelector('input[aria-label="Note title"]'))`));
 await setInput('[data-notes-pane="properties"] input[aria-label="Note title"]','Renamed docking fixture');
 await select('Pane content','outline');await select('New pane placement','below');await click('＋ Add pane');
 await until(()=>evaluate(`${panel('outline')}?.innerText.includes('Fixture heading')`));
 await send('Network.enable');await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await evaluate(`(()=>{const e=${panel('editor')}.querySelector('[contenteditable="true"]');e.focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand('insertText',false,' Offline draft kept');})()`);
 await close('Note editor');await until(()=>evaluate(`Boolean(${panel('editor')})&&document.body.textContent.includes('Save or resolve pending work')`));
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await close('Note editor');await until(()=>evaluate(`!${panel('editor')}`));
 // An outline link reopens the editor and retains the rich text instance.
 await evaluate(`${panel('outline')}.querySelector('nav button').click()`);
 await until(()=>evaluate(`window.__editor===${panel('editor')}?.querySelector('[contenteditable="true"]')`));
 const move=await evaluate(`(()=>{const tabs=[...document.querySelectorAll('.dv-tab')],a=tabs.find(e=>e.textContent.trim()==='Outline').getBoundingClientRect(),b=tabs.find(e=>e.textContent.trim()==='Properties').getBoundingClientRect();return {x:a.left+20,y:a.top+a.height/2,tx:b.left+35,ty:b.top+b.height/2};})()`);
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:move.x,y:move.y,button:'left',buttons:1,clickCount:1});
 for(let i=1;i<=16;i++)await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:move.x+(move.tx-move.x)*i/16,y:move.y+(move.ty-move.y)*i/16,buttons:1});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:move.tx,y:move.ty,button:'left',buttons:0,clickCount:1});
 await until(()=>evaluate(`(()=>{const tabs=[...document.querySelectorAll('.dv-tab')],a=tabs.find(e=>e.textContent.trim()==='Outline'),b=tabs.find(e=>e.textContent.trim()==='Properties');return !!a?.closest('.dv-groupview')&&a.closest('.dv-groupview')===b?.closest('.dv-groupview');})()`));
 await checkPaneFocus({evaluate,send,until,click,...{"paneSelector": "[data-notes-pane=\"editor\"]", "paneAttribute": "data-notes-pane", "rootSelector": "[data-notes-docking]", "tabTitle": "Note editor"}});
 for(const id of ['connections','related']){await select('Pane content',id);await select('New pane placement','within');await click('＋ Add pane');await until(()=>evaluate(`Boolean(${panel(id)})`));}
 await close('Connections');await until(()=>evaluate(`!${panel('connections')}`));await close('Related notes');await until(()=>evaluate(`!${panel('related')}`));
 await click('Expand graph ↗');await until(()=>evaluate(`Boolean(document.querySelector('dialog[open] [data-testid="knowledge-graph"]'))`));
 await click('Close expanded graph · Esc');await until(()=>evaluate(`!document.querySelector('dialog[open]')&&window.__editor===${panel('editor')}?.querySelector('[contenteditable="true"]')`));
 await setInput('input[aria-label="Layout name"]','Notes focus');await click('Save layout');await until(()=>evaluate(`document.body.textContent.includes('Saved “Notes focus”')`));
 await click('Reset panes');await until(()=>evaluate(`document.querySelectorAll('[data-notes-pane]').length===3`));
 await select('Saved notes layouts','Notes focus');await until(()=>evaluate(`document.querySelectorAll('[data-notes-pane]').length===5&&window.__editor===${panel('editor')}?.querySelector('[contenteditable="true"]')`));
 await send('Emulation.setDeviceMetricsOverride',{width:900,height:1000,deviceScaleFactor:1,mobile:false});
 await until(()=>evaluate(`Boolean(document.querySelector('[data-notes-docking]'))&&window.__editor===${panel('editor')}?.querySelector('[contenteditable="true"]')&&!document.querySelector('dialog[open]')`));await send('Emulation.clearDeviceMetricsOverride');
 await checkCompactPanes({evaluate,send,until,...{"rootSelector": "[data-notes-docking]", "paneAttribute": "data-notes-pane", "defaultIds": ["explorer", "editor", "graph"], "activeTitle": "Note editor", "identitySelectors": ["[data-notes-pane=\"editor\"] [contenteditable=\"true\"]", "[data-notes-pane=\"graph\"] .react-flow"]}});
 await evaluate(`localStorage.setItem('notes-dock-mode:workspace','false')`);
 console.log('Reloading Notes');await send('Page.reload');await until(()=>evaluate(`typeof window.__editor==='undefined'&&document.querySelectorAll('[data-notes-pane]').length===5&&${panel('editor')}?.innerText.includes('Docked note survives')&&${panel('graph')}?.querySelector('.react-flow')&&!document.body.textContent.includes('Checking browser drafts')`));
 await evaluate(`window.__finalEditor=${panel('editor')}.querySelector('[data-testid="knowledge-note-editor"]');void 0`);
 await send('Page.bringToFront');try{await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);const screenshot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile('/tmp/leetanki-notes-docking.png',Buffer.from(screenshot.data,'base64'));}catch(error){console.log('Screenshot unavailable: '+error.message);}
 // Clicking a graph node selects that note without discarding the saved arrangement.
 await until(()=>evaluate(`Boolean(${panel('graph')}?.querySelector('[data-id="note:${process.env.DOCK_FIXTURE_TARGET}"]'))`));
 await evaluate(`${panel('graph')}.querySelector('[data-id="note:${process.env.DOCK_FIXTURE_TARGET}"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
 await until(()=>evaluate(`location.pathname==='/notes/${process.env.DOCK_FIXTURE_TARGET}'&&${panel('editor')}?.innerText.includes('Target note content')&&document.querySelectorAll('[data-notes-pane]').length===5`));
 await send('Page.navigate',{url:'http://127.0.0.1:3349/notes'});
 await until(()=>evaluate(`location.pathname==='/notes'&&${panel('editor')}?.innerText.includes('Your notebook')&&document.querySelectorAll('[data-notes-pane]').length===5`));
 await send('Page.navigate',{url:'http://127.0.0.1:3349/notes/problem/'+process.env.DOCK_FIXTURE_PROBLEM});
 await until(()=>evaluate(`Boolean(${panel('editor')}?.querySelector('[data-testid="problem-note-editor"] textarea[aria-label="Key insight"]'))`));
 await setInput('[data-notes-pane="editor"] textarea[aria-label="Key insight"]','Docked problem insight');
 await close('Note editor');await until(()=>evaluate(`!${panel('editor')}`));
 await select('Pane content','editor');await click('＋ Add pane');
 await until(()=>evaluate(`${panel('editor')}?.querySelector('textarea[aria-label="Key insight"]')?.value==='Docked problem insight'`));
 await checkCompactStartup({evaluate,send,until,click,...{"rootSelector": "[data-notes-docking]", "paneAttribute": "data-notes-pane", "defaultIds": ["explorer", "editor", "graph"], "readyExpression": "document.querySelector('[data-notes-pane=\"editor\"] textarea[aria-label=\"Key insight\"]')?.value==='Docked problem insight'", "screenshotName": "leetanki-notes-mobile.png"}});
 if(exceptions.length)throw new Error(exceptions.join('\n'));
 console.log('Notes docking browser check passed: live editing, graph, properties, outline, tab drag, save failure, presets, reload, default panes, home and problem notes.');
}catch(error){try{await debugScreen?.();}catch{}throw error;}finally{
 ws?.close();if(browser&&browser.exitCode===null){const ended=once(browser,'exit');browser.kill('SIGTERM');await ended;}if(server.exitCode===null){server.kill('SIGTERM');const kill=setTimeout(()=>server.kill('SIGKILL'),3000);await serverExit;clearTimeout(kill);}await rm(profile,{recursive:true,force:true});
}

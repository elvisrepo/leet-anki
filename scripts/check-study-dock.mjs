import { checkCompactPanes, checkCompactStartup } from './check-compact-panes.mjs';
import { checkPaneFocus } from './check-pane-focus.mjs';
import {spawn} from 'node:child_process';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {once} from 'node:events';
const root='/home/sevi/leet_anki';
const release=JSON.parse(await readFile(`${root}/.desktop-builds/current.json`,'utf8')).build;
if(!process.env.KNOWLEDGE_ISOLATED_DB) throw new Error('Run only in a disposable database.');
const profile=await mkdtemp('/tmp/leetanki-dock-chrome-');
let browser,ws,debugScreen,serverLogs='',browserLogs='';
const server=spawn(process.execPath,[`${root}/node_modules/next/dist/bin/next`,'start','--port','3347','--hostname','127.0.0.1'],{cwd:root,env:{...process.env,LEETANKI_DESKTOP_BUILD:release},stdio:['ignore','pipe','pipe']});
const serverExit=once(server,'exit');
server.stdout.on('data',d=>serverLogs+=d);server.stderr.on('data',d=>serverLogs+=d);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,timeout=30000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const result=await fn();if(result)return result;await pause(100);}throw new Error('Timed out waiting for graph: '+serverLogs.slice(-300)+' '+browserLogs.slice(-300));}
try{
 await until(()=>serverLogs.includes('Ready in'));
 browser=spawn('/usr/bin/google-chrome-stable',['--headless=new','--disable-gpu',`--user-data-dir=${profile}`,'--remote-debugging-port=0','--window-size=1920,1080',`http://127.0.0.1:3347/study/${process.env.DOCK_FIXTURE_SOURCE}?unit=${process.env.DOCK_FIXTURE_UNIT}`],{stdio:['ignore','ignore','pipe']});
 browser.stderr.on('data',d=>browserLogs+=d);
 const match=await until(()=>browserLogs.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/));
 const pages=await fetch(`http://127.0.0.1:${match[1]}/json/list`).then(r=>r.json());
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await once(ws,'open');
 let seq=0;const pending=new Map();
 ws.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.id){const promise=pending.get(data.id);if(!promise)return;pending.delete(data.id);if(data.error)promise.reject(new Error(data.error.message));else promise.resolve(data.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Browser command timed out: '+method));},15000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});ws.send(JSON.stringify({id,method,params}));});
 debugScreen=async()=>{const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/tmp/leetanki-study-docking-failure.png',Buffer.from(shot.data,'base64'));};
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};

 const exceptions=[];
 ws.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.method==='Runtime.exceptionThrown')exceptions.push(data.params.exceptionDetails.exception?.description||data.params.exceptionDetails.text);});
 await send('Runtime.enable');
 const findButton=text=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
 const click=async text=>{console.log('Click: '+text);const clicked=await evaluate(`(()=>{const b=${findButton(text)};if(!b||b.disabled)return false;b.click();return true;})()`);if(!clicked)throw new Error('Missing button: '+text);};
 const select=async(label,value)=>evaluate(`(()=>{const el=document.querySelector('select[aria-label='+${JSON.stringify(JSON.stringify(label))}+']');if(!el)throw new Error('Missing select');el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const panel=key=>`document.querySelector('[data-study-pane="${key}"]')`;
 await until(()=>evaluate(`(()=>{const notes=document.querySelector('[data-testid="study-notes"]');return notes&&!notes.textContent.includes('Checking browser drafts')&&!!document.querySelector('[data-study-docking]');})()`));
 await until(()=>evaluate(`Boolean(${panel('source')} && ${panel('notebook')} && ${panel('notebook')}.querySelector('[data-testid="study-notes"]'))`));
 // A source DOM node and its local state must survive moving and splitting.
 await evaluate(`window.__sourceNode=${panel('source')}.firstElementChild;window.__sourceNode.dataset.preserved='yes';`);
 // Expanding an inline drawing in a docked notebook must escape ancestor clipping.
 await evaluate(`document.querySelector('[aria-label="Edit block 2"]').click()`);
 await until(()=>evaluate(`Boolean(${panel('notebook')}.querySelector('.excalidraw'))`));
 await evaluate(`window.__inlineDrawing=${panel('notebook')}.querySelector('.excalidraw');void 0`);
 await click('Expand drawing');
 await until(()=>evaluate(`(()=>{const expanded=document.querySelector('[data-expanded-drawing="true"]'),pane=${panel('notebook')};if(!expanded||!pane)return false;const r=expanded.getBoundingClientRect(),p=pane.getBoundingClientRect(),button=expanded.querySelector('button'),b=button.getBoundingClientRect();return Math.abs(r.left-p.left)<2&&Math.abs(r.top-p.top)<2&&Math.abs(r.width-p.width)<2&&Math.abs(r.height-p.height)<2&&button.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))&&expanded.querySelector('.excalidraw')===window.__inlineDrawing;})()`));
 try{const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile('/tmp/leetanki-expanded-drawing.png',Buffer.from(shot.data,'base64'));}catch{}
 await click('Return to block');
 await until(()=>evaluate(`!document.querySelector('[data-expanded-drawing="true"]')&&${panel('notebook')}.querySelector('.excalidraw')===window.__inlineDrawing`));
 await click('Expand drawing');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await until(()=>evaluate(`!document.querySelector('[data-expanded-drawing="true"]')&&${panel('notebook')}.querySelector('.excalidraw')===window.__inlineDrawing`));
 await select('Pane content','block:fixture-text'); await click('＋ Add pane');
 await until(()=>evaluate(`Boolean(${panel('block:fixture-text')}?.querySelector('[contenteditable="true"]'))`));
 await evaluate(`(()=>{const e=${panel('block:fixture-text')}.querySelector('[contenteditable="true"]');window.__textEditor=e;e.focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand('insertText',false,' Docked edit survives');})()`);
 await select('Pane content','block:fixture-drawing');await select('New pane placement','below');await click('＋ Add pane');
 await until(()=>evaluate(`Boolean(${panel('block:fixture-drawing')}?.querySelector('.excalidraw'))`));
 await evaluate(`window.__drawing=${panel('block:fixture-drawing')}.querySelector('.excalidraw');void 0`);
 // Move a real tab with trusted pointer events, docking it into another tab bar.
 const move=await evaluate(`(()=>{const tabs=[...document.querySelectorAll('.dv-tab')];const text=tabs.find(e=>e.textContent.includes('Dock text'));const source=tabs.find(e=>e.textContent.includes('Fixture source'));if(!text||!source)throw new Error('Tab missing');const a=text.getBoundingClientRect(),b=source.getBoundingClientRect();return {x:a.left+20,y:a.top+a.height/2,tx:b.left+35,ty:b.top+b.height/2};})()`);
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:move.x,y:move.y,button:'left',buttons:1,clickCount:1});
 for(let i=1;i<=16;i++)await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:move.x+(move.tx-move.x)*i/16,y:move.y+(move.ty-move.y)*i/16,buttons:1});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:move.tx,y:move.ty,button:'left',buttons:0,clickCount:1});await pause(500);
 await until(()=>evaluate(`window.__textEditor===${panel('block:fixture-text')}?.querySelector('[contenteditable="true"]') && window.__drawing===${panel('block:fixture-drawing')}?.querySelector('.excalidraw')`));
 const grouped=await evaluate(`(()=>{const text=[...document.querySelectorAll('.dv-tab')].find(e=>e.textContent.includes('Dock text'));const source=[...document.querySelectorAll('.dv-tab')].find(e=>e.textContent.includes('Fixture source'));return !!text?.closest('.dv-groupview') && text.closest('.dv-groupview')===source?.closest('.dv-groupview');})()`);
 if(!grouped)throw new Error('Dragging did not stack the two tabs');
 await evaluate(`(()=>{const b=[...${panel('block:fixture-text')}.querySelectorAll('button')].find(b=>b.textContent==='Return to notebook');if(!b)throw new Error('Return button missing');b.click();})()`);
 await until(()=>evaluate(`!${panel('block:fixture-text')}`));
 await select('Pane content','block:fixture-text');await select('New pane placement','right');await click('＋ Add pane');
 await until(()=>evaluate(`window.__textEditor===${panel('block:fixture-text')}?.querySelector('[contenteditable="true"]')`));

 await checkPaneFocus({evaluate,send,until,click,...{"paneSelector": "[data-study-pane=\"block:fixture-text\"]", "paneAttribute": "data-study-pane", "rootSelector": "[data-study-docking]", "tabTitle": "Dock text"}});
 await select('Pane content',`material:${process.env.DOCK_FIXTURE_OTHER}`);await select('New pane placement','right');await click('＋ Add pane');
 await until(()=>evaluate(`Boolean(${panel(`material:${process.env.DOCK_FIXTURE_OTHER}`)}?.textContent.includes('Second material'))`));
 await select('Pane content','cards');await select('New pane placement','within');await click('＋ Add pane');
 await until(()=>evaluate(`Boolean(${panel('cards')})`));
 // Closing the notebook pane must not destroy blocks docked elsewhere.
 await evaluate(`(()=>{const tab=[...document.querySelectorAll('.dv-tab')].find(e=>e.textContent.trim()==='Notebook');tab?.querySelector('button[aria-label="Close tab"]')?.click();})()`);
 await until(()=>evaluate(`!${panel('notebook')} && window.__textEditor===${panel('block:fixture-text')}?.querySelector('[contenteditable="true"]')`));
 // Shrinking the app beside the native browser must keep the docking layout alive.
 await send('Emulation.setDeviceMetricsOverride',{width:900,height:1000,deviceScaleFactor:1,mobile:false});
 await until(()=>evaluate(`Boolean(document.querySelector('[data-study-docking]')) && window.__textEditor===${panel('block:fixture-text')}?.querySelector('[contenteditable="true"]')`));
 await send('Emulation.clearDeviceMetricsOverride');
 // Save using the same inline name field in browsers and Electron.
 await evaluate(`(()=>{const el=document.querySelector('input[aria-label="Layout name"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Video notes layout');el.dispatchEvent(new Event('input',{bubbles:true}));})()`);await click('Save layout');
 await until(()=>evaluate(`document.body.textContent.includes('Saved “Video notes layout”')`));
 const serialized=await evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify('study-dock-presets:'+process.env.DOCK_FIXTURE_NOTE+':'+process.env.DOCK_FIXTURE_SOURCE)}))['Video notes layout']`);
 if(!serialized?.layout?.panels?.['block:fixture-text'])throw new Error('Named layout lost content references');
 // Reset closes panes, but must leave the saved notebook and embedded drawing intact.
 await click('Reset panes');
 await until(()=>evaluate(`document.querySelectorAll('[data-study-pane]').length===2`));
 await select('Saved study layouts','Video notes layout');
 await until(()=>evaluate(`Boolean(${panel('block:fixture-text')}?.querySelector('[contenteditable="true"]')?.textContent.includes('Docked edit survives') && ${panel('block:fixture-drawing')}?.querySelector('.excalidraw'))`));
 await checkCompactPanes({evaluate,send,until,...{"rootSelector": "[data-study-docking]", "paneAttribute": "data-study-pane", "defaultIds": ["source", "notebook"], "activeTitle": "Notebook", "identitySelectors": ["[data-study-pane=\"block:fixture-text\"] [contenteditable=\"true\"]", "[data-study-pane=\"block:fixture-drawing\"] .excalidraw"]}});
 await evaluate(`localStorage.setItem('study-dock-mode:${process.env.DOCK_FIXTURE_NOTE}','false')`);
 console.log('Reloading');await send('Page.reload');
 await until(()=>evaluate(`typeof window.__sourceNode==='undefined'`));
 await until(()=>evaluate(`Boolean(${panel('block:fixture-text')}?.querySelector('[contenteditable="true"]')?.textContent.includes('Docked edit survives') && ${panel('block:fixture-drawing')}?.querySelector('.excalidraw'))`));
 console.log('Taking optional screenshot');try{await send('Page.bringToFront');const screenshot=await send('Page.captureScreenshot',{format:'png',optimizeForSpeed:true,captureBeyondViewport:false});await writeFile('/tmp/leetanki-study-docking.png',Buffer.from(screenshot.data,'base64'));}catch(error){console.log('Screenshot unavailable: '+error.message);}
 await evaluate(`window.__finalText=document.querySelector('[data-study-pane="block:fixture-text"] [contenteditable="true"]');void 0`);
 await click('Reset panes');await until(()=>evaluate(`document.querySelectorAll('[data-study-pane]').length===2&&document.querySelector('[data-testid="study-notes"]')?.contains(window.__finalText)`));
 await checkCompactStartup({evaluate,send,until,click,...{"rootSelector": "[data-study-docking]", "paneAttribute": "data-study-pane", "defaultIds": ["source", "notebook"], "readyExpression": "Boolean(document.querySelector('[data-testid=\"study-notes\"]'))&&!document.body.textContent.includes('Checking browser drafts')", "screenshotName": "leetanki-study-mobile.png"}});
 if(exceptions.length)throw new Error(exceptions.join('\n'));
 console.log('Study docking browser check passed: split, tab drag, single editor identity, extra material, recall cards, named layout, reload, default panes.');
}catch(error){try{await debugScreen?.();}catch{}throw error;}finally{
 ws?.close();if(browser&&browser.exitCode===null){const ended=once(browser,'exit');browser.kill('SIGTERM');await ended;}if(server.exitCode===null){server.kill('SIGTERM');const kill=setTimeout(()=>server.kill('SIGKILL'),3000);await serverExit;clearTimeout(kill);}await rm(profile,{recursive:true,force:true});
}

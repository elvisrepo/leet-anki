/** Verify responsive tabs without replacing the user's desktop arrangement or editors. */
export async function checkCompactPanes({ evaluate, send, until, rootSelector, paneAttribute, defaultIds, activeTitle, identitySelectors }) {
  console.log('Checking compact tabbed panes');
  const ids = () => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(`[${paneAttribute}]`)}),node=>node.getAttribute(${JSON.stringify(paneAttribute)})).sort()`);
  const before = await ids();
  await evaluate(`window.__compactNodes=${JSON.stringify(identitySelectors)}.map(selector=>document.querySelector(selector));void 0`);
  if(!await evaluate('window.__compactNodes.every(Boolean)'))throw new Error('Missing editor before compact layout check');
  await send('Emulation.setDeviceMetricsOverride',{width:480,height:900,deviceScaleFactor:1,mobile:false});
  await until(async()=>JSON.stringify(await ids())===JSON.stringify([...defaultIds].sort()));
  await until(()=>evaluate(`document.querySelector(${JSON.stringify(rootSelector)})?.querySelectorAll('.dv-groupview').length===1&&window.__compactNodes.every(node=>node.isConnected)`));
  const point = await evaluate(`(()=>{const tab=[...document.querySelectorAll('.dv-tab')].find(node=>node.textContent.trim()===${JSON.stringify(activeTitle)});if(!tab)throw new Error('Missing compact tab');const r=tab.querySelector('.dv-default-tab-content').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',buttons:0,clickCount:1});
  await until(()=>evaluate(`(()=>{const node=[...document.querySelectorAll('.dv-tab')].find(node=>node.textContent.trim()===${JSON.stringify(activeTitle)});return !!node&&node.classList.contains('dv-active-tab')&&window.__compactNodes.every(node=>node.isConnected);})()`));
  await until(()=>evaluate(`[...document.querySelectorAll(${JSON.stringify(`[${paneAttribute}]`)})].every(node=>!node.inert||getComputedStyle(node).display==='none')`));
  await send('Emulation.clearDeviceMetricsOverride');
  await until(async()=>JSON.stringify(await ids())===JSON.stringify(before));
  await until(()=>evaluate('window.__compactNodes.every(node=>node.isConnected)'));
  if(await evaluate(`[...document.querySelectorAll('button')].some(node=>['Fixed layout','Arrange panes'].includes(node.textContent.trim()))`))throw new Error('A retired layout toggle is still visible');
}
export async function checkCompactStartup({ evaluate, send, until, click, rootSelector, paneAttribute, defaultIds, readyExpression, screenshotName }) {
  console.log('Checking compact page startup');
  await send('Emulation.setDeviceMetricsOverride',{width:480,height:900,deviceScaleFactor:1,mobile:false});
  await until(()=>evaluate(`document.querySelector(${JSON.stringify(rootSelector)})?.querySelectorAll('.dv-groupview').length===1`));
  await evaluate('window.__compactStartupMarker=true');
  await send('Page.reload');
  await until(()=>evaluate(`typeof window.__compactStartupMarker==='undefined'&&document.querySelector(${JSON.stringify(rootSelector)})?.querySelectorAll('.dv-groupview').length===1&&(${readyExpression})`));
  await click('Reset panes');
  await until(()=>evaluate(`document.querySelector(${JSON.stringify(rootSelector)})?.querySelectorAll('.dv-groupview').length===1&&JSON.stringify([...document.querySelectorAll(${JSON.stringify(`[${paneAttribute}]`)})].map(node=>node.getAttribute(${JSON.stringify(paneAttribute)})).sort())===${JSON.stringify(JSON.stringify([...defaultIds].sort()))}`));
  if(await evaluate(`[...document.querySelectorAll('button')].some(node=>['Fixed layout','Arrange panes'].includes(node.textContent.trim()))`))throw new Error('A retired layout toggle is still visible on compact startup');
  await until(()=>evaluate(`[...document.querySelectorAll(${JSON.stringify(`[${paneAttribute}]`)})].every(node=>!node.inert||getComputedStyle(node).display==='none')`));
  if(screenshotName)try{
    const {writeFile}=await import('node:fs/promises');
    await send('Page.bringToFront');await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    const screenshot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile('/tmp/'+screenshotName,Buffer.from(screenshot.data,'base64'));
  }catch(error){console.log('Compact screenshot unavailable: '+error.message);}
}

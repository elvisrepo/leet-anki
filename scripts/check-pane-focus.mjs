/** Browser assertions shared by the isolated Study, Practice, and Notes checks. */
export async function checkPaneFocus({ evaluate, send, until, click, paneSelector, paneAttribute, rootSelector, tabTitle }) {
  console.log('Checking pane maximize/restore: '+tabTitle);
  const rects = () => evaluate(`(()=>{const result={};for(const pane of document.querySelectorAll(${JSON.stringify(`[${paneAttribute}]`)})){const r=pane.getBoundingClientRect();if(r.width>0&&r.height>0&&!pane.closest('[inert]'))result[pane.getAttribute(${JSON.stringify(paneAttribute)})]={x:r.x,y:r.y,width:r.width,height:r.height};}return result;})()`);
  await until(()=>evaluate(`(()=>{const root=document.querySelector(${JSON.stringify(rootSelector)});if(!root)return false;const bounds=root.getBoundingClientRect();return [...root.querySelectorAll(${JSON.stringify(`[${paneAttribute}]`)})].every(pane=>{const r=pane.getBoundingClientRect();return !r.width||!r.height||!!pane.closest('[inert]')||r.x>=bounds.x-2&&r.y>=bounds.y-2&&r.right<=bounds.right+2&&r.bottom<=bounds.bottom+2;});})()`));
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  const before = await rects();
  await evaluate(`window.__focusPaneElement=document.querySelector(${JSON.stringify(paneSelector)});window.__focusPaneChild=window.__focusPaneElement.firstElementChild;void 0`);
  const doubleClick = async () => {
    const point=await evaluate(`(()=>{const tab=[...document.querySelectorAll('.dv-tab')].find(e=>e.textContent.trim()===${JSON.stringify(tabTitle)});if(!tab)throw new Error('Missing focus tab');const r=tab.querySelector('.dv-default-tab-content').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    for(const clickCount of [1,2]) {
      await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',buttons:1,clickCount});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',buttons:0,clickCount});
    }
  };
  const isMaximized=()=>evaluate(`(()=>{const pane=document.querySelector(${JSON.stringify(paneSelector)}),root=document.querySelector(${JSON.stringify(rootSelector)});return !!pane&&!!root&&[...root.querySelectorAll('button')].some(e=>e.textContent.trim()==='Restore panes')&&pane.getBoundingClientRect().width>root.getBoundingClientRect().width*.95&&pane===window.__focusPaneElement&&pane.firstElementChild===window.__focusPaneChild;})()`);
  const assertRestored = async () => {
    await until(()=>evaluate(`![...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Restore panes')`));
    let after;
    try { await until(async () => {
      after=await rects();
      return Object.keys(before).length===Object.keys(after).length&&Object.entries(before).every(([id,rect]) => after[id]&&Object.entries(rect).every(([key,value]) => Math.abs(after[id][key]-value)<=3));
    },5000); } catch { throw new Error('Restoring changed pane visibility or split proportions: '+JSON.stringify({before,after})); }
    if(!await evaluate(`document.querySelector(${JSON.stringify(paneSelector)})===window.__focusPaneElement&&window.__focusPaneElement.firstElementChild===window.__focusPaneChild`))throw new Error('Maximizing remounted a pane');
  };
  await doubleClick();await until(isMaximized);
  await doubleClick();await assertRestored();
  await click('Maximize pane');await until(isMaximized);
  await click('Restore panes');await assertRestored();
  await click('Maximize pane');await until(isMaximized);
  await evaluate(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Restore panes').focus()`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await assertRestored();
}

/** Read-only browser checks. Run with Electron against a running dev or production server. */
import { app, BrowserWindow } from 'electron';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const origin = process.env.LEETANKI_UI_URL || 'http://localhost:3000';
const output = process.env.LEETANKI_UI_SHOTS || '/tmp/leetanki-ui-review';
const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-review-ui-'));
app.setPath('userData', profile);
app.on('window-all-closed', () => {});
void app.whenReady().then(async () => {
const deadline = setTimeout(() => { console.error('UI check timed out'); app.exit(1); }, process.env.LEETANKI_UI_NEXT_PASS ? 180000 : 90000);
const win = new BrowserWindow({ show: true, width: 1440, height: 900, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
win.webContents.session.webRequest.onBeforeRequest({ urls:['http://*/*','https://*/*'] }, (details, callback) => callback({ cancel: new URL(details.url).origin !== new URL(origin).origin }));
const js = expression => win.webContents.executeJavaScript(expression);
const wait = async expression => { const end = Date.now()+45000; while (Date.now()<end) { if (await js(expression)) return; await new Promise(resolve => setTimeout(resolve,100)); } throw new Error(`UI did not settle: ${expression}`); };
try {
  await mkdir(output, { recursive: true });
  console.log('Checking Study layout…');
  void win.loadURL(`${origin}/study`).catch(error => console.error(String(error))); 
  await wait("document.querySelector('[data-study-home]')?.checkVisibility() && document.querySelector('[data-study-home]').getBoundingClientRect().width>100");
  await js("document.fonts.ready.then(() => true)");
  const checks = [];
  for (const width of [1440, 390, 320]) {
    win.setContentSize(width, 900);
    await wait(`innerWidth === ${width}`);
    await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await new Promise(resolve => setTimeout(resolve, 200));
    const result = await js(`(() => {
      const root=document.querySelector('[data-study-home]'), style=getComputedStyle(root);
      const nav=document.querySelector('nav[data-app-nav]'), buttons=[...nav.querySelectorAll(':scope > div > a, :scope > div > button')];
      return { width:innerWidth, undefinedClasses:document.querySelectorAll('[class~=undefined]').length, display:style.display, padding:parseFloat(style.paddingLeft), overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1, mobile:getComputedStyle(nav).display!=='none', tops:buttons.map(button=>Math.round(button.getBoundingClientRect().top)), navHeight:nav.getBoundingClientRect().height, bottomPadding:parseFloat(getComputedStyle(document.querySelector('[data-app-main]')).paddingBottom) };
    })()`);
    assert.equal(result.undefinedClasses, 0, 'CSS modules must export class names');
    assert.equal(result.display, 'flex', 'Study CSS module must style the layout');
    if (width>640) assert.ok(result.padding > 0, 'Desktop Study CSS module must supply padding');
    assert.equal(result.overflow, false, `Study must fit ${width}px`);
    if (width<768) { assert.equal(result.tops.length,6); assert.equal(new Set(result.tops).size,1, 'All six navigation items must occupy one row'); assert.ok(result.bottomPadding>=result.navHeight,'Content must reserve space for the fixed navigation'); }
    checks.push(result);
    await writeFile(path.join(output, `study-${width}.png`), (await win.webContents.capturePage()).toPNG());
  }
  void win.loadURL(`${origin}/this-page-does-not-exist-ui-check`).catch(error => console.error(String(error))); 
  await wait("document.querySelector('#not-found-title')?.checkVisibility()");
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(await js("getComputedStyle(document.body).backgroundColor"), 'rgb(11, 13, 18)');
  assert.ok(await js("!!document.querySelector('a[href=\"/study\"]')"));
  await writeFile(path.join(output, 'not-found.png'), (await win.webContents.capturePage()).toPNG());
  if (process.env.LEETANKI_UI_NEXT_PASS === '1') {
    for (const width of [390, 320]) {
      win.setContentSize(width,900);
      for (const [route,label] of [['/problems','Practice sections'],['/cards','Cards views']]) {
        void win.loadURL(`${origin}${route}`);
        await wait(`document.querySelector('nav[aria-label="${label}"]')?.checkVisibility()`);
        await wait("document.readyState === 'complete'");
        const selector=`nav[aria-label="${label}"]`;
        await js(`document.querySelector('${selector}').lastElementChild.click()`);
        await wait(`document.querySelector('${selector}')?.checkVisibility() && document.querySelector('${selector}')?.lastElementChild.matches('[aria-current=page],[aria-pressed=true]')`);
        await wait(`(() => { const nav=document.querySelector('${selector}'), r=nav.getBoundingClientRect(), selected=nav.lastElementChild.getBoundingClientRect(); return selected.left>=r.left-2 && selected.right<=r.right+2; })()`);
        assert.equal(await js(`new Set([...document.querySelector('${selector}').children].map(node=>Math.round(node.getBoundingClientRect().top))).size`),1,'Section navigation must stay in one row');
        assert.equal(await js('document.documentElement.scrollWidth>document.documentElement.clientWidth+1'),false,`${route} must fit ${width}px`);
        await new Promise(resolve=>setTimeout(resolve,200));
        await writeFile(path.join(output, `${route.slice(1)}-${width}.png`),(await win.webContents.capturePage()).toPNG());
      }
      void win.loadURL(`${origin}/settings`);
      await wait("document.querySelector('[aria-label=\"Settings sections\"]')?.checkVisibility()");
      assert.equal(await js("new Set([...document.querySelector('[aria-label=\"Settings sections\"]').children].map(node=>Math.round(node.getBoundingClientRect().top))).size"),2,'Settings must use two mobile rows');
      await new Promise(resolve=>setTimeout(resolve,200));
      await writeFile(path.join(output,`settings-${width}.png`),(await win.webContents.capturePage()).toPNG());
      void win.loadURL(`${origin}/analytics?range=7`);
      await wait("document.querySelector('[aria-label=\"Solved history range\"]')?.checkVisibility()");
      await wait("document.querySelector('[aria-label=\"Solved history range\"] [aria-current=page]')?.textContent === '7 days'");
      assert.equal(await js("getComputedStyle(document.querySelector('[aria-label=\"Practice outcome breakdown\"] > div')).gridTemplateColumns.split(' ').length"),2,'Analytics stats must use two mobile columns');
      assert.equal(await js('document.documentElement.scrollWidth>document.documentElement.clientWidth+1'),false,'Analytics must fit its viewport');
      await new Promise(resolve=>setTimeout(resolve,200));
      await writeFile(path.join(output,`analytics-${width}.png`),(await win.webContents.capturePage()).toPNG());
    }
  }
  clearTimeout(deadline);
  console.log(JSON.stringify({ study:checks, darkNotFound:true, screenshots:output }));
  win.destroy(); await rm(profile,{recursive:true,force:true}); app.exit(0);
} catch (error) {
  clearTimeout(deadline);
  console.error(error);
  if (!win.isDestroyed()) console.error(await js("JSON.stringify([...document.querySelectorAll('[data-section-tabs] nav')].map(nav => ({label:nav.ariaLabel, width:nav.clientWidth, scroll:nav.scrollLeft, total:nav.scrollWidth, right:nav.getBoundingClientRect().right, children:[...nav.children].map(child=>({text:child.textContent,selected:child.getAttribute('aria-current')||child.getAttribute('aria-pressed'),left:child.getBoundingClientRect().left,right:child.getBoundingClientRect().right}))})))").catch(()=>''));
  if (!win.isDestroyed()) { await writeFile(path.join(output,'failure.png'),(await win.webContents.capturePage()).toPNG()).catch(()=>{}); win.destroy(); }
  await rm(profile,{recursive:true,force:true}); app.exit(1);
}

});

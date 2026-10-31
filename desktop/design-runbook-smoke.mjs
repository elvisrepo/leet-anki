import { writeFile } from 'node:fs/promises';

/** Exercise the actual framework pane against a disposable design problem. */
export async function designRunbookSmoke({ shell, appView, origin }) {
  shell.show(); shell.focus();
  const contents = appView.webContents;
  const wait = async expression => { const end = Date.now() + 15000; while (Date.now() < end) { if (await contents.executeJavaScript(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Runbook UI did not settle: ${expression}`); };
  const state = await shell.webContents.executeJavaScript('window.desktop.state()');
  if (state.visible) await shell.webContents.executeJavaScript("window.desktop.command({ type: 'toggle' })");
  await contents.loadURL(`${origin}/problems/runbook-smoke/design`);
  await wait("!!Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'framework')");
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'framework').click()");
  await wait("!!document.getElementById('runbook-panel-run')");
  await contents.executeJavaScript("document.querySelector('#runbook-phase-requirements input[type=checkbox]').click()");
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Start phase').click()");
  await wait("Array.from(document.querySelectorAll('button')).some(node => node.textContent.trim() === 'Pause')");
  await new Promise(resolve => setTimeout(resolve, 1200));
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Pause').click()");
  await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await writeFile('/tmp/leetanki-design-runbook.png', (await contents.capturePage()).toPNG());
  await contents.executeJavaScript("document.getElementById('runbook-tab-playbook').click()");
  await wait("document.getElementById('runbook-panel-playbook')?.textContent.includes('Trade-off sentence')");
  await contents.executeJavaScript("document.getElementById('runbook-tab-scale').click()");
  await wait("!!document.querySelector('[aria-label=\"Scale estimates\"]')");
  await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await writeFile('/tmp/leetanki-design-scale.png', (await contents.capturePage()).toPNG());
  await contents.executeJavaScript("document.getElementById('runbook-tab-run').click()");
  await wait("document.querySelector('#runbook-phase-requirements input').checked");
  for (let i = 0; i < 8; i++) {
    await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Complete & next →').click()");
    await wait(`!!document.querySelector('#runbook-panel-run > ol > li:nth-child(${i + 2}) button[aria-expanded=true]')`);
  }
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(node => node.textContent.trim() === 'Finish session').click()");
  await wait("document.body.textContent.includes('9/9 phases')");
  return { checklist: true, timer: true, playbook: true, scale: true, ninePhases: true };
}

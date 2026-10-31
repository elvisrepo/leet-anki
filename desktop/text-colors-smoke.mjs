import { writeFile } from 'node:fs/promises';

export async function textColorsSmoke({ shell, appView, origin, fixture }) {
  shell.show(); shell.focus(); const contents = appView.webContents;
  const wait = async expression => { const end = Date.now() + 15000; while (Date.now() < end) { if (await contents.executeJavaScript(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Text colors did not settle: ${expression}`); };
  const click = label => contents.executeJavaScript(`document.querySelector(${JSON.stringify(`button[aria-label=${JSON.stringify(label)}]`)}).click()`);
  const select = () => contents.executeJavaScript(`(() => { const editor = document.querySelector('[contenteditable="true"]'); editor.focus(); const range = document.createRange(); range.selectNodeContents(editor.querySelector('p')); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); })()`);
  const state = await shell.webContents.executeJavaScript('window.desktop.state()');
  if (state.visible) await shell.webContents.executeJavaScript("window.desktop.command({ type: 'toggle' })");
  await contents.loadURL(`${origin}/study/${fixture}`);
  await wait("!!document.querySelector('[aria-label=\"Edit block 1\"]')");
  await click('Edit block 1'); await wait("!!document.querySelector('[contenteditable=true]')");
  await select(); await click('Text color'); await click('Blue text');
  await click('Highlight color'); await click('Yellow highlight');
  await wait("!!document.querySelector('[contenteditable] span[data-text-color=blue]') && !!document.querySelector('[contenteditable] mark[data-highlight-color=yellow]')");
  await click('Finish editing block 1');
  await wait("!!document.querySelector('[data-block-mode=preview] span[data-text-color=blue]') && !!document.querySelector('[data-block-mode=preview] mark[data-highlight-color=yellow]')");
  await contents.loadURL(`${origin}/study/${fixture}`);
  await wait("!!document.querySelector('[data-block-mode=preview] mark[data-highlight-color=yellow]')");
  await click('Edit block 1'); await wait("!!document.querySelector('[contenteditable] span[data-text-color=blue]') && !!document.querySelector('[contenteditable] mark[data-highlight-color=yellow]')");
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'markdown').click()");
  await wait("document.querySelector('[aria-label=\"Markdown source\"]')?.value.includes('data-text-color=\"blue\"')");
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'preview').click()");
  await wait("!!document.querySelector('[data-testid=journal-rich-text] .journal-prose mark[data-highlight-color=yellow]')");
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'write').click()");
  await select(); await click('Text color');
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Default text').click()");
  await wait("!document.querySelector('[contenteditable] span[data-text-color]') && !!document.querySelector('[contenteditable] mark[data-highlight-color=yellow]')");
  await click('Highlight color');
  await contents.executeJavaScript("Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'No highlight').click()");
  await wait("!document.querySelector('[contenteditable] mark[data-highlight-color]')");
  await select(); await click('Text color'); await click('Purple text'); await click('Highlight color'); await click('Yellow highlight');
  await contents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await writeFile('/tmp/leetanki-text-colors.png', (await contents.capturePage()).toPNG());
  await click('Finish editing block 1'); await wait("!!document.querySelector('[data-block-mode=preview] span[data-text-color=purple]')");
  return { saved: true, reopened: true, markdown: true, preview: true, separateReset: true };
}

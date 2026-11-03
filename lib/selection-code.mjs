/** Normalize only structurally identified code, before cloned DOM loses its CSS whitespace rules.
 * Kept self-contained so Electron can run this exact function in the selected browser frame.
 * @param {HTMLElement} root
 */
export function normalizeSelectionCode(root) {
  const aliases = { py:'python', python:'python', python3:'python', 'python 3':'python', javascript:'javascript', js:'javascript', typescript:'typescript', ts:'typescript', 'plain text':'plaintext', plaintext:'plaintext', text:'plaintext', 'c++':'cpp', cpp:'cpp', 'c#':'csharp', csharp:'csharp', java:'java', kotlin:'kotlin', go:'go', rust:'rust', bash:'bash', shell:'bash', sql:'sql', json:'json', html:'html', css:'css', ruby:'ruby', swift:'swift' };
  const languageName = text => aliases[text.trim().toLowerCase()] || '';
  function hint(node) {
    for (let element=node, depth=0; element && element!==root && depth<5; element=element.parentElement,depth++) {
      const value=element.getAttribute('data-language') || element.getAttribute('data-code-language') || /(?:^|\s)(?:language|lang)-([\w+#.-]+)/.exec(element.getAttribute('class') || '')?.[1];
      if (value && /^[\w+#.-]{1,40}$/.test(value)) return languageName(value) || value.toLowerCase();
      // Read language labels beside an identified editor, never infer code from prose.
      const sibling=element.previousElementSibling;
      if (sibling && !sibling.querySelector('pre,code,.cm-editor,.cm-content')) {
        const label=sibling.cloneNode(true);
        for (const control of Array.from(label.querySelectorAll('button,svg,[role=button]'))) control.parentNode?.removeChild(control);
        const language=languageName(label.textContent || '');
        if (language) return language;
      }
    }
    return '';
  }
  function textOf(node, top=false) {
    if (node.nodeType===3) return node.nodeValue || '';
    if (node.nodeType!==1) return '';
    if (node.tagName==='BR') return '\n';
    if (['BUTTON','SVG','SCRIPT','STYLE'].includes(node.tagName) || node.classList.contains('cm-gutters') || node.classList.contains('cm-widgetBuffer')) return '';
    let text=Array.from(node.childNodes).map(child=>textOf(child)).join('');
    if (!top && ['DIV','P'].includes(node.tagName) && !text.endsWith('\n')) text+='\n';
    return text;
  }
  const candidates=Array.from(root.querySelectorAll('pre,.cm-editor,.cm-content,.monaco-editor,[data-code-block],[data-testid="code-block"],.code-block,code[data-language],code[class*="language-"],code[class*="lang-"]'));
  const found=new Set(candidates);
  for (const node of candidates) {
    let nested=false;
    for (let parent=node.parentElement; parent && parent!==root; parent=parent.parentElement) if (found.has(parent)) { nested=true; break; }
    if (nested || !root.contains(node)) continue;
    const content=node.querySelector('.cm-content,.view-lines') || node.querySelector('code') || node;
    const language=hint(content) || hint(node);
    const lines=Array.from(content.querySelectorAll('.cm-line,.view-line'));
    const text=(lines.length ? lines.map(line=>textOf(line,true).replace(/\n$/, '')).join('\n') : textOf(content,true)).replace(/\u00a0/g,' ');
    const pre=root.ownerDocument.createElement('pre'), code=root.ownerDocument.createElement('code');
    if (language) code.setAttribute('class',`language-${language}`);
    code.textContent=text; pre.appendChild(code); node.parentNode.replaceChild(pre,node);
  }
}

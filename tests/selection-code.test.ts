import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { normalizeSelectionCode } from '../lib/selection-code.mjs';
import { selectionMarkdown } from '../lib/selection-markdown';
// Use the same DOM implementation Turndown already depends on.
const dependency=createRequire(createRequire(import.meta.url).resolve('turndown'));
const {createWindow}=dependency('@mixmark-io/domino');
function capture(html: string) { const root=createWindow(`<main>${html}</main>`).document.querySelector('main'); normalizeSelectionCode(root); return {root,markdown:selectionMarkdown({text:'code selection',html:root.innerHTML},'https://example.com').markdown}; }
it('keeps CodeMirror line boundaries, indentation, blank lines and language without copying gutters or controls',()=>{
  const {root,markdown}=capture('<p>Explanation with <code>s[left]</code>.</p><div><div>Python<button>Copy code</button><button>Run</button></div><div class="cm-editor"><div class="cm-gutters">1 2 3 4</div><div class="cm-content"><div class="cm-line">for right in range(len(s)):</div><div class="cm-line">    while duplicate:</div><div class="cm-line">        left += 1</div><div class="cm-line"><br></div><div class="cm-line">    seen.add(s[right])</div></div></div></div>');
  expect(root.querySelectorAll('pre').length).toBe(1);
  expect(markdown).toContain('```python\nfor right in range(len(s)):\n    while duplicate:\n        left += 1\n\n    seen.add(s[right])\n```');
  expect(markdown).toContain('`s[left]`');expect(markdown).not.toContain('1 2 3 4');expect(markdown).not.toContain('Copy code');
});
it('recognizes language-labelled code without a pre tag and leaves ordinary Python prose alone',()=>{
  const {markdown}=capture('<p>Python is a useful language.</p><code class="language-python"><div>s = "abcabcbb"</div><div>print(s)</div></code>');
  expect(markdown).toContain('```python\ns = "abcabcbb"\nprint(s)\n```');expect(markdown).toContain('Python is a useful language.');
});
it('keeps standard pre/code blocks intact and normalizes an editor nested inside pre only once',()=>{
  const {root,markdown}=capture('<pre><div>Python</div><div class="cm-editor"><div class="cm-content"><div class="cm-line">if ready:</div><div class="cm-line">    run()</div></div></div></pre>');
  expect(root.querySelectorAll('pre').length).toBe(1);expect(markdown).toContain('```python\nif ready:\n    run()\n```');
});

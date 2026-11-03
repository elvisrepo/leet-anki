import { expect, it } from 'vitest';
import { selectionMarkdown } from '../lib/selection-markdown';
import { recallMarkdownHtml } from '../lib/recall-html';
it('keeps headings, emphasis, fenced code, tables and original math while discarding page controls', () => {
  const {markdown} = selectionMarkdown({text:'selected explanation',html:`<article><h2>Amortized analysis</h2><p>Both <strong>pointers</strong> move <em>forward</em>.</p><button>Copy code</button><pre><code class="language-python">while s[right] in seen:\n    left += 1\n</code></pre><table><tr><th>Algorithm</th><th>Cost</th></tr><tr><td>Sliding window</td><td><code>O(n)</code></td></tr></table><p><span data-selection-math="inline">n \\times n</span></p><span data-selection-math="display">T(n) \\le 3n</span><a href="/lesson">Read more</a><script>alert(1)</script><img src="javascript:alert(1)"></article>`},'https://example.com/chat');
  expect(markdown).toContain('## Amortized analysis');expect(markdown).toContain('**pointers**');expect(markdown).toContain('_forward_');
  expect(markdown).toContain('```python\nwhile s[right] in seen:\n    left += 1\n```');
  expect(markdown).toContain('| Algorithm | Cost |');expect(markdown).toContain('| Sliding window | `O(n)` |');
  expect(markdown).toContain('$n \\times n$');expect(markdown).toContain('$$\nT(n) \\le 3n\n$$');
  expect(markdown).toContain('https://example.com/lesson');expect(markdown).not.toContain('Copy code');expect(markdown).not.toContain('alert(1)');
  const html=recallMarkdownHtml(markdown,'https://app.example.com');expect(html).toContain('<table>');expect(html).toContain('language-python');expect(html).toContain('T(n)');
});
it('preserves literal Markdown characters when only plain text was captured',()=>{
  expect(selectionMarkdown({text:'a * b\n$x$'},'https://example.com').markdown).toBe('a \\* b  \n\\$x\\$');
});

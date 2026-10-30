import { expect, it } from 'vitest';
import { studySelectionBlocks } from '../lib/study-selection-blocks';
import { studySelection } from '../lib/study-selection.mjs';

const html = `<h2>Hash lookups</h2><p><strong>Key lookup</strong> is O(1). Read <a href="/guide">the guide</a>.</p><ul><li>First point</li><li>Second point</li></ul><pre><code class="language-python"><span>values = set(d.values())</span>\n2 in values\n</code></pre><p>Build once.</p><pre><code class="language-python">d = {"a": 1}\n"a" in d</code></pre>`;
it('keeps headings, emphasis, lists, links, and separate language-specific code blocks', () => {
  const blocks = studySelectionBlocks({ text: 'Hash lookups and code', html }, 'https://example.com/chat');
  expect(blocks.map(block => block.type)).toEqual(['text', 'code', 'text', 'code', 'text']);
  expect(blocks[0]).toMatchObject({ text: expect.stringContaining('## Hash lookups') });
  expect(blocks[0]).toMatchObject({ text: expect.stringContaining('**Key lookup**') });
  expect(blocks[0]).toMatchObject({ text: expect.stringContaining('-   First point') });
  expect(blocks[0]).toMatchObject({ text: expect.stringContaining('https://example.com/guide') });
  expect(blocks[1]).toMatchObject({ language: 'python', code: 'values = set(d.values())\n2 in values' });
  expect(blocks[3]).toMatchObject({ language: 'python', code: 'd = {"a": 1}\n"a" in d' });
  expect(blocks[4]).toMatchObject({ text: 'Source: https://example.com/chat' });
});

it('removes executable HTML and controls, handles embedded backticks, and rejects oversized selections', () => {
  const blocks = studySelectionBlocks({ text: 'Visible', html: '<script>bad()</script><style>bad style</style><button>Copy</button><p onclick="bad()">Visible <a href="javascript:bad()">link</a></p><pre data-language="js"><code>const s = "```";</code></pre>' }, 'https://example.com');
  const saved = JSON.stringify(blocks);
  expect(saved).not.toContain('bad()'); expect(saved).not.toContain('Copy'); expect(saved).not.toContain('onclick');
  expect(blocks.find(block => block.type === 'code')).toMatchObject({ language: 'javascript', code: 'const s = "```";' });
  expect(studySelectionBlocks(undefined, 'https://example.com')).toEqual([]);
  expect(studySelectionBlocks({ text: 'Plain text' }, 'https://example.com')[0]).toMatchObject({ type: 'text', text: 'Plain text' });
  expect(() => studySelection({ text: 'x'.repeat(100001) })).toThrow('too large');
  expect(() => studySelection({ text: 'visible', html: 'x'.repeat(1000001) })).toThrow('too large');
});

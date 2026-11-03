import { recallAssetReferences, remapRecallImages } from '../lib/recall-assets';
import { describe, expect, it } from 'vitest';
import { clozeNumbers, clozeText, plainToMarkdown, recallSides, validatePresentation } from '../lib/recall-presentation';
import { recallHtmlMarkdown, recallMarkdownHtml } from '../lib/recall-html';
import { exportRecallText } from '../lib/recall-text-export';
import { parseRecallText } from '../lib/recall-text';
describe('Rich recall cards', () => {
  it('exports problem links as absolute URLs for Anki', () => {
    const html = recallMarkdownHtml('[Problem](/problems/sliding-window) and [Source](https://example.com/lesson)', 'http://localhost:3000');
    expect(html).toContain('href="http://localhost:3000/problems/sliding-window"');
    expect(html).toContain('href="https://example.com/lesson"');
  });
  it('groups numbered deletions and hides answers while retaining other context', () => {
    const question = 'The {{c1::capital::city}} of {{c2::France}} is {{c1::Paris}}.';
    expect(clozeNumbers(question)).toEqual([1, 2]);
    expect(clozeText('Formula {{c1::$x^{2}$}}', 1, true)).toBe('Formula $x^{2}$');
    expect(clozeNumbers('{{c1::}}')).toEqual([]);
    expect(clozeText(question, 1, false)).toBe('The [city] of France is […].');
    expect(clozeText(question, 2, false)).toBe('The capital of […] is Paris.');
    expect(recallSides({ question, answer: 'Europe', presentation: { format: 'markdown', cloze: 1 } }).back).toBe('The capital of France is Paris.\n\nEurope');
    expect(() => validatePresentation(question, { format: 'markdown', cloze: 3 })).toThrow();
    expect(plainToMarkdown('a * b\n$x$')).toContain('\\*');
  });
  it('remaps attachment destinations without changing examples in code', () => {
    const text = '![a](</api/assets/1>) and `example /api/assets/1`';
    expect(recallAssetReferences(text).map((ref) => ref.id)).toEqual([1]);
    expect(remapRecallImages(text, new Map([[1, 55]]))).toBe('![a](</api/assets/55>) and `example /api/assets/1`');
  });
  it('exports formatted Markdown, code, image URLs and Anki-compatible math without unsafe HTML', () => {
    const html = recallMarkdownHtml('**Bold** and $x^2$\n\n```python\nprint(1)\n```\n\n![diagram](/api/assets/42)\n\n<script>alert(1)</script>', 'http://localhost:3000');
    expect(html).toContain('<strong>Bold</strong>'); expect(html).toContain('\\(x^2\\)'); expect(html).toContain('<pre><code class="language-python">');
    expect(html).toContain('http://localhost:3000/api/assets/42'); expect(html).not.toContain('<script>');
    expect(recallHtmlMarkdown('<b>Bold</b> and \\(x^2\\)<img src="https://example.com/image.png"><script>bad()</script>')).toContain('$x^2$');
    expect(recallHtmlMarkdown('<b>Bold</b>')).toContain('**Bold**');
    expect(recallHtmlMarkdown('\\[x^2\\]')).toMatch(/\$\$\s*x\^2\s*\$\$/);
    expect(recallHtmlMarkdown('<img src="javascript:alert(1)">')).not.toContain('javascript:');
  });
  it('exports cloze reviews as Basic cards and retains original content for app round trips', () => {
    const card = { id: crypto.randomUUID(), question: '{{c1::Paris}} is in {{c2::France}}', answer: 'Extra', presentation: { format: 'markdown' as const, cloze: 1 }, deck: 'Places', tags: [], sourceHref: null };
    const table = parseRecallText(exportRecallText([card], 'tsv', 'http://localhost:3000'));
    expect(table.rows[0][0]).toContain('[…] is in France'); expect(table.rows[0][1]).toContain('Paris is in France');
    expect(JSON.parse(table.rows[0][6])).toMatchObject({ question: card.question, answer: 'Extra', presentation: card.presentation });
  });
});

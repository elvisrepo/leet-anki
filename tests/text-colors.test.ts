import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import { describe, expect, it } from 'vitest';
import { colorToken, rehypeTextColors } from '../lib/text-colors';
import { recallHtmlMarkdown, recallMarkdownHtml } from '../lib/recall-html';

const render = (text: string) => renderToStaticMarkup(createElement(Markdown, { rehypePlugins: [rehypeTextColors] }, text));
describe('palette marks in saved Markdown', () => {
  it('renders nested text/highlight with bold and links, while keeping code literal', () => {
    const html = render('<span data-text-color="red">red **bold** <mark data-highlight-color="yellow">both</mark> [link](/notes/one)</span> and `code <mark data-highlight-color="pink">text</mark>`');
    expect(html).toContain('color:#fca5a5');
    expect(html).toContain('background-color:#fef08a');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('href="/notes/one"');
    expect(html).toContain('&lt;mark');
  });
  it('does not enable arbitrary HTML, CSS, scripts, or event attributes', () => {
    expect(colorToken('<span data-text-color="red" onclick="alert(1)">')).toBeNull();
    expect(colorToken('<span data-text-color="url(javascript:bad)">')).toBeNull();
    const html = render('<span style="color:red" onclick="alert(1)">unsafe</span> <script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(html).not.toMatch(/<(?:script|img|span)\b/);
    expect(html).toContain('unsafe');
  });
  it('preserves palette formatting across Anki HTML export and import', () => {
    const markdown = '<span data-text-color="blue">blue **bold**</span> and <mark data-highlight-color="green">remember</mark>';
    const html = recallMarkdownHtml(markdown, 'http://localhost:3000');
    expect(html).toContain('color:#93c5fd');
    expect(html).toContain('background-color:#bbf7d0');
    const restored = recallHtmlMarkdown(html);
    expect(restored).toContain('<span data-text-color="blue">blue **bold**</span>');
    expect(restored).toContain('<mark data-highlight-color="green">remember</mark>');
    const hostile = recallHtmlMarkdown('<span data-text-color="blue" style="background-image:url(javascript:evil)" onclick="evil()">safe text</span>');
    expect(hostile).not.toContain('evil');
  });
});

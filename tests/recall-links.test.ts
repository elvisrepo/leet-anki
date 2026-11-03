import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { RecallContent } from '../components/recall/content';

it('keeps problem backlinks inside the workspace and external sources in a new tab', () => {
  const html = renderToStaticMarkup(createElement(RecallContent, {format: 'markdown', value: 'Problem: [Sliding window](/problems/sliding-window)\n\nSource: [Chat](https://chatgpt.com/c/example)'}));
  expect(html).toContain('href="/problems/sliding-window"');
  expect(html).not.toContain('href="/problems/sliding-window" target="_blank"');
  expect(html).toContain('href="https://chatgpt.com/c/example" target="_blank"');
});

import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Callout, CollapsibleSection } from '../lib/notebook-container-nodes';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import { describe, expect, it } from 'vitest';
import { remarkNotebookContainers } from '../lib/notebook-containers';
import { rehypeTextColors } from '../lib/text-colors';
import { recallMarkdownHtml, recallHtmlMarkdown } from '../lib/recall-html';
import { wikiReferences } from '../lib/knowledge';
const render = (text: string) => renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [remarkNotebookContainers], rehypePlugins: [rehypeTextColors] }, text));

describe('structured text containers', () => {
  it('serializes actual nested editor nodes with quoted blank lines so reload retains structure', () => {
    const require = createRequire(realpathSync(new URL('../node_modules/tiptap-markdown/package.json', import.meta.url)));
    const { MarkdownSerializer, defaultMarkdownSerializer } = require('prosemirror-markdown');
    const schema = getSchema([StarterKit, Callout, CollapsibleSection]);
    const doc = schema.node('doc', null, [schema.node('collapsibleSection', { title: 'Proof' }, [
      schema.node('callout', { kind: 'warning' }, [schema.node('paragraph', null, schema.text('Check retries.'))]),
      schema.node('paragraph', null, schema.text('Keep this paragraph too.')),
    ])]);
    const serializer = new MarkdownSerializer({ ...defaultMarkdownSerializer.nodes, callout: Callout.storage.markdown.serialize, collapsibleSection: CollapsibleSection.storage.markdown.serialize }, {});
    const html = render(serializer.serialize(doc));
    expect(html).toContain('<details');
    expect(html).toContain('data-notebook-callout="warning"');
    expect(html).toContain('Keep this paragraph too.');
    expect(html).not.toContain('<blockquote');
  });
  it('renders callouts and initially closed sections with nested formatting and links', () => {
    const html = render('> [!WARNING]\n>\n> **Check retries** and [notes](/notes/one).\n\n> [!DETAILS] Why this works\n>\n> <span data-text-color="blue">The proof</span>\n>\n> > [!TIP]\n> >\n> > Use an invariant.');
    expect(html).toContain('data-notebook-callout="warning"');
    expect(html).toContain('<strong>Check retries</strong>');
    expect(html).toContain('href="/notes/one"');
    expect(html).toContain('<details data-notebook-section="true"');
    expect(html).not.toContain(' open');
    expect(html).toContain('Why this works</summary>');
    expect(html).toContain('data-notebook-callout="tip"');
    expect(html).toContain('color:#93c5fd');
  });
  it('keeps ordinary quotes, code, escaped markers, and unknown kinds unchanged', () => {
    for (const input of ['> ordinary quote', '> [!CUSTOM]\n> body', '> \\[!NOTE]\n> literal', '```\n> [!WARNING]\n> text\n```', '`[!DETAILS] example`']) {
      expect(render(input)).not.toContain('data-notebook-');
    }
    expect(render('> [!DETAILS] <img src=x onerror=evil()>\n>\n> safe')).not.toContain('<img');
  });
  it('retains wiki link discovery inside folded content', () => {
    expect(wikiReferences('> [!DETAILS] Proof\n>\n> Read [[Invariant]]')).toMatchObject([{ target: 'Invariant' }]);
  });
  it('exports and imports callout/section bodies through Anki HTML', () => {
    const markdown = '> [!DETAILS] Explanation\n>\n> > [!MISTAKE]\n> >\n> > Forgot **empty input**.';
    const html = recallMarkdownHtml(markdown, 'http://localhost:3000');
    expect(html).toContain('<details'); expect(html).toContain('data-notebook-callout="mistake"');
    const restored = recallHtmlMarkdown(html);
    expect(restored).toContain('[!DETAILS] Explanation');
    expect(restored).toContain('[!MISTAKE]');
    expect(restored).toContain('Forgot **empty input**.');
  });
});

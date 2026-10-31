import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { describe, expect, it } from 'vitest';
import { NotebookTable } from '../lib/notebook-tables';
import { rehypeNotebookBreaks } from '../lib/notebook-breaks';
import { recallMarkdownHtml, recallHtmlMarkdown } from '../lib/recall-html';

const render = (text: string) => renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeNotebookBreaks] }, text));
describe('notebook tables and checklists', () => {
  it('saves ordinary first-row cells and multi-paragraph cells as a readable Markdown table', () => {
    const require = createRequire(realpathSync(new URL('../node_modules/tiptap-markdown/package.json', import.meta.url)));
    const { MarkdownSerializer, defaultMarkdownSerializer: defaults } = require('prosemirror-markdown');
    const schema = getSchema([StarterKit, TableKit.configure({ table: false }), NotebookTable]);
    const p = (text: string) => schema.node('paragraph', null, schema.text(text));
    const cell = (...text: string[]) => schema.node('tableCell', null, text.map(p));
    const table = schema.node('table', null, [schema.node('tableRow', null, [cell('Choice'), cell('Trade-off')]), schema.node('tableRow', null, [cell('a|b'), cell('First paragraph', 'Second paragraph')])]);
    const cellSerializer = new MarkdownSerializer(defaults.nodes, defaults.marks);
    const context = { editor: { storage: { markdown: { serializer: cellSerializer } } } };
    const serializer = new MarkdownSerializer({ ...defaults.nodes, table: NotebookTable.storage.markdown.serialize.bind(context) }, defaults.marks);
    const markdown = serializer.serialize(schema.node('doc', null, [table]));
    expect(markdown).toContain('| Choice | Trade-off |');
    expect(markdown).toContain('a\\|b');
    const html = render(markdown);
    expect(html).toContain('<table>');
    expect(html).toContain('a|b');
    expect(html).toContain('First paragraph<br/><br/>Second paragraph');
    expect(render('`<br>`')).not.toContain('<br/>');
    expect(render('<br onclick="evil()">')).not.toContain('<br onclick');
  });
  it('preserves table columns, inline formatting and cell line breaks through Anki HTML', () => {
    const original = '| Approach | Cost |\n| --- | --- |\n| **Hash map** | O(n)<br>Extra memory |';
    const restored = recallHtmlMarkdown(recallMarkdownHtml(original, 'http://localhost:3000'));
    expect(restored).toContain('| Approach | Cost |');
    expect(restored).toContain('**Hash map**');
    expect(render(restored)).toContain('O(n)<br/>Extra memory');
  });
  it('retains checked and unchecked items through Anki HTML export and import', () => {
    const html = recallMarkdownHtml('- [x] Test empty input\n- [ ] Revisit complexity', 'http://localhost:3000');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked');
    const markdown = recallHtmlMarkdown(html);
    expect(markdown).toContain('- [x] Test empty input');
    expect(markdown).toContain('- [ ] Revisit complexity');
    expect(recallHtmlMarkdown('<input type="text" value="secret"><input type="checkbox" onclick="evil()">')).not.toContain('evil');
  });
});

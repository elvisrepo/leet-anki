import { describe, expect, it } from 'vitest';
import { journalTableOfContents } from '../lib/journal-toc';
import { MAX_BLOCK_TITLE_CHARS, validateBlocks, type JournalBlock } from '../lib/journal';
import { blockSearchText } from '../lib/knowledge';
const blocks: JournalBlock[] = [
  { id: 'text', type: 'text', text: 'A **short** introduction.\n\nAnother paragraph.' },
  { id: 'board', type: 'board', scene: null },
  { id: 'code', type: 'code', language: 'python', code: 'print(1)' },
  { id: 'image', type: 'image', assetId: 1 },
  { id: 'video', type: 'embed', url: 'https://youtu.be/abcdefghijk' },
  { id: 'problem', type: 'problem', problemId: 7 },
];
describe('journal table of contents', () => {
  it('gives every block a useful label, including problem titles and empty text', () => {
    expect(journalTableOfContents(blocks, new Map([[7, 'Two Sum']])).map((item) => item.title)).toEqual(['A short introduction.', 'Drawing', 'Python code', 'Image', 'YouTube video', 'Two Sum']);
    expect(journalTableOfContents([{ id: 'empty', type: 'text', text: '' }])[0].title).toBe('Text block');
  });
  it('promotes the first heading once and preserves the hierarchy of further headings', () => {
    const [item] = journalTableOfContents([{ id: 'a', type: 'text', text: '# Introduction\n\n## Approach\n\n### Details\n\n## Complexity\n\n# Closing\n\n```\n# Ignored code\n```' }]);
    expect(item.title).toBe('Introduction');
    expect(item.headings.map((heading) => heading.text)).toEqual(['Approach', 'Complexity', 'Closing']);
    expect(item.headings[0].children[0]).toMatchObject({ text: 'Details', index: 2 });
    expect(item.headings[0].index).toBe(1);
  });
  it('retains all headings under a distinct custom block title', () => {
    const [item] = journalTableOfContents([{ id: 'a', type: 'text', title: 'My plan', text: '# Introduction\n\n## Approach' }]);
    expect(item.title).toBe('My plan');
    expect(item.headings[0]).toMatchObject({ text: 'Introduction', index: 0 });
    expect(item.headings[0].children[0].text).toBe('Approach');
  });
  it('keeps identities tied to blocks after renaming, reordering and deleting', () => {
    const next = journalTableOfContents([{ ...blocks[1], title: 'Architecture diagram' }, blocks[0]]);
    expect(next.map((item) => [item.id, item.title])).toEqual([['board', 'Architecture diagram'], ['text', 'A short introduction.']]);
    expect(next).toHaveLength(2);
  });
  it('preserves optional titles on all block types when validating serialized content', () => {
    const titled = blocks.map((block) => ({ ...block, title: `Title ${block.id}` }));
    expect(validateBlocks(JSON.parse(JSON.stringify(titled)))).toEqual({ ok: true, blocks: titled });
    expect(validateBlocks([{ ...blocks[0], title: 42 }]).ok).toBe(false);
    expect(validateBlocks([{ ...blocks[0], title: 'x'.repeat(MAX_BLOCK_TITLE_CHARS + 1) }]).ok).toBe(false);
    expect(validateBlocks([{ ...blocks[0], title: '  ' }])).toEqual({ ok: true, blocks: [blocks[0]] });
  });
  it('includes visual block titles in the existing search text', () => {
    expect(blockSearchText([{ ...blocks[1], title: 'Architecture diagram' }, blocks[2]])).toBe('Architecture diagram\nprint(1)');
  });
});

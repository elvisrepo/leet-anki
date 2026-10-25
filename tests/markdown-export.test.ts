import { describe, expect, it } from 'vitest';
import { markdownDocumentPath, referencedExportAssets, renderMarkdownDocument, rewriteMarkdown, safeExportName, type MarkdownDocument } from '../lib/markdown-export';
import type { KnowledgeDocument } from '../lib/knowledge';

const doc: MarkdownDocument = { id: 'one', kind: 'note', title: 'A note', folder: 'Systems/Networks', tags: ['tcp'], blocks: [], createdAt: '2026-10-01', updatedAt: '2026-10-25' };
describe('portable Markdown export', () => {
  it('creates safe collision-free paths while keeping folder organization', () => {
    expect(safeExportName('../CON')).toBe('-CON');
    expect(safeExportName('CON')).toBe('_CON');
    const path = markdownDocumentPath({ ...doc, title: '../A:note? [test]', folder: '../CON/a\\b' });
    expect(path).toMatch(/^Notes\/Untitled\/_CON\/a-b\//);
    expect(path).not.toContain('..');
    expect(markdownDocumentPath(doc)).not.toBe(markdownDocumentPath({ ...doc, id: 'two' }));
  });
  it('rewrites actual Markdown destinations, including references, preserving code, labels and titles', () => {
    const source = '[**Name**](/notes/one "a ] title")\n\n![image][ref]\n\n[ref]: /api/assets/9 "Picture"\n\n`[code](/notes/one)`\n\n```md\n[x](/notes/one)\n```';
    const result = rewriteMarkdown(source, (url) => url.startsWith('/notes') ? 'local.md' : url.startsWith('/api/assets') ? '../image.png' : url);
    expect(result).toContain('[**Name**](<local.md> "a ] title")');
    expect(result).toContain('[ref]: <../image.png> "Picture"');
    expect(result).toContain('`[code](/notes/one)`');
    expect(result).toContain('```md\n[x](/notes/one)\n```');
    expect(result).toContain('![image][ref]');
    expect(rewriteMarkdown('[![photo](/api/assets/9)](/notes/one)', (url) => url.startsWith('/notes') ? 'local.md' : '../image.png')).toBe('[![photo](<../image.png>)](<local.md>)');
  });
  it('exports every block, embedded drawing images, metadata, portable links, and long code fences', () => {
    const other = { ...doc, id: 'two', title: 'Other' };
    const catalog = [other].map((row): KnowledgeDocument => ({ ...row, id: 'note:two', kind: 'note', href: '/notes/two', searchText: '', outgoing: [], unresolved: [] }));
    const input: MarkdownDocument = { ...doc, blocks: [
      { id: 't', type: 'text', text: '## Heading\n\n[[Other]] and [App](/study/a?unit=b)\n\n![inline](/api/assets/7)\n\n- [x] Task\n\n| A | B |\n| - | - |\n| C | D |' },
      { id: 'c', type: 'code', language: 'python', title: 'Example', code: 'print("```")' },
      { id: 'i', type: 'image', assetId: 7 },
      { id: 'e', type: 'embed', url: 'https://youtube.com/watch?v=abc' },
      { id: 'p', type: 'problem', problemId: 42 },
      { id: 'b', type: 'board', scene: { elements: [{ type: 'image', fileId: 'picture' }], files: { picture: { id: 'picture', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAEC', created: 1 } } } },
    ] };
    const paths = new Map([['note:one', markdownDocumentPath(input)], ['note:two', markdownDocumentPath(other)]]);
    const result = renderMarkdownDocument(input, paths, new Map([[7, 'attachments/image-7.png']]), catalog, 'https://app.example', new Map([[42, { title: 'Two Sum', slug: 'two-sum', leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }]]));
    const md = result[0].text;
    expect(md).toContain('tags: ["tcp"]'); expect(md).toContain('folder: "Systems/Networks"');
    expect(md).toContain('Other--note-74776f.md'); expect(md).not.toContain('[[Other]]');
    expect(md).toContain('https://app.example/study/a?unit=b');
    expect(md).toContain('../../../attachments/image-7.png');
    expect(md).toContain('````python\nprint("```")\n````');
    expect(md).toContain('## Example'); expect(md).toContain('- [x] Task'); expect(md).toContain('| C | D |');
    expect(md).toContain('[Two Sum](<https://leetcode.com/problems/two-sum/>)');
    expect(md).toContain('youtube.com/watch?v=abc');
    expect(result[1].path).toMatch(/^attachments\/.*\.excalidraw$/);
    expect(JSON.parse(result[1].text).files.picture.dataURL).toBe('data:image/png;base64,AAEC');
    expect(referencedExportAssets([input])).toEqual([7]);
  });
  it('stops on missing images rather than silently dropping them', () => {
    expect(() => renderMarkdownDocument({ ...doc, blocks: [{ id: 'i', type: 'image', assetId: 999 }] }, new Map([['note:one', markdownDocumentPath(doc)]]), new Map(), [], 'https://app.example', new Map())).toThrow('Missing image');
    expect(() => renderMarkdownDocument({ ...doc, blocks: [{ id: 'b', type: 'board', scene: { elements: [{ type: 'image', fileId: 'missing' }] } }] }, new Map([['note:one', markdownDocumentPath(doc)]]), new Map(), [], 'https://app.example', new Map())).toThrow('missing an embedded image');
  });
});

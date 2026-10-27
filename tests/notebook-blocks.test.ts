import { describe, expect, it } from 'vitest';
import { nextNotebookBlock, monacoBlockLanguage, insertNotebookBlock } from '../lib/notebook-blocks';
import { newBoardBlock, newCodeBlock, newEmbedBlock, newImageBlock, newProblemBlock, newTextBlock } from '../lib/journal';

describe('notebook block navigation', () => {
  it('advances in the current block order without inserting another block', () => {
    const a = newTextBlock('a'), b = newCodeBlock('python', 'print(1)');
    expect(nextNotebookBlock([a, b], a.id)).toEqual({ nextId: b.id });
    expect(nextNotebookBlock([b, a], b.id)).toEqual({ nextId: a.id });
    expect(nextNotebookBlock([a], 'missing')).toBeNull();
  });
  it('continues code in its language and other content with an empty text block', () => {
    const code = newCodeBlock('typescript', 'const a = 1;');
    const next = nextNotebookBlock([code], code.id)!;
    expect(next.added).toMatchObject({ id: next.nextId, type: 'code', language: 'typescript', code: '' });
    expect(next.nextId).not.toBe(code.id);
    const text = newTextBlock('hello');
    expect(nextNotebookBlock([text], text.id)?.added).toMatchObject({ type: 'text', text: '' });
  });
  it('respects the document block limit when advancing from the last block', () => {
    const blocks = Array.from({ length: 200 }, () => newTextBlock());
    expect(nextNotebookBlock(blocks, blocks[199].id)).toBeNull();
    expect(nextNotebookBlock(blocks, blocks[0].id)).toEqual({ nextId: blocks[1].id });
  });
  it('maps language aliases to Monaco grammars without changing the stored block language', () => {
    for (const [stored, editor] of [['c', 'cpp'], ['jsx', 'javascript'], ['tsx', 'typescript'], ['bash', 'shell'], ['python', 'python']]) expect(monacoBlockLanguage(stored)).toBe(editor);
  });
});

describe('between-block insertion', () => {
  it('inserts every supported block type at the chosen side without changing existing blocks', () => {
    const first = newTextBlock('first'), last = newTextBlock('last'), blocks = [first, last];
    for (const added of [newTextBlock(), newCodeBlock(), newBoardBlock(), newImageBlock(9), newProblemBlock(12), newEmbedBlock('https://youtu.be/dQw4w9WgXcQ')]) {
      expect(insertNotebookBlock(blocks, first.id, 'after', added)).toEqual([first, added, last]);
      expect(insertNotebookBlock(blocks, last.id, 'before', added)).toEqual([first, added, last]);
    }
    expect(blocks).toEqual([first, last]);
  });
  it('rejects missing anchors, duplicate identities, and documents at the block limit', () => {
    const block = newTextBlock();
    expect(insertNotebookBlock([block], 'missing', 'before', newBoardBlock())).toBeNull();
    expect(insertNotebookBlock([block], block.id, 'after', block)).toBeNull();
    const full = Array.from({ length: 200 }, () => newTextBlock());
    expect(insertNotebookBlock(full, full[0].id, 'before', newImageBlock(1))).toBeNull();
  });
});

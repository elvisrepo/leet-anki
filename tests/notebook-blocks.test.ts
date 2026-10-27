import { describe, expect, it } from 'vitest';
import { nextNotebookBlock, monacoBlockLanguage } from '../lib/notebook-blocks';
import { newCodeBlock, newTextBlock } from '../lib/journal';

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

import { MAX_BLOCKS, newCodeBlock, newTextBlock, type JournalBlock } from './journal';

/** Notebook advance follows current order, not creation order. Code keeps its language. */
export function nextNotebookBlock(blocks: JournalBlock[], id: string): { nextId: string; added?: JournalBlock } | null {
  const index = blocks.findIndex((block) => block.id === id);
  if (index < 0) return null;
  if (blocks[index + 1]) return { nextId: blocks[index + 1].id };
  if (blocks.length >= MAX_BLOCKS) return null;
  const current = blocks[index];
  const added = current.type === 'code' ? { ...newCodeBlock(), language: current.language } : newTextBlock();
  return { nextId: added.id, added };
}
export function monacoBlockLanguage(language: string): string {
  return ({ c: 'cpp', jsx: 'javascript', tsx: 'typescript', bash: 'shell' } as Record<string, string>)[language] || language || 'plaintext';
}

export function insertNotebookBlock(blocks: JournalBlock[], anchorId: string, position: 'before' | 'after', added: JournalBlock): JournalBlock[] | null {
  const index = blocks.findIndex((block) => block.id === anchorId);
  if (index < 0 || blocks.length >= MAX_BLOCKS || blocks.some((block) => block.id === added.id)) return null;
  const next = [...blocks];
  next.splice(index + (position === 'after' ? 1 : 0), 0, added);
  return next;
}

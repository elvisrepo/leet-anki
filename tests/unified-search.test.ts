import { describe, expect, it } from 'vitest';
import { blockSearchFragments, blockSearchText } from '../lib/knowledge';
import { searchFocus, isSearchKind } from '../lib/global-search';
import type { JournalBlock } from '../lib/journal';

describe('saved-content search locations', () => {
  it('stores small Unicode character offsets instead of duplicate block bodies', () => {
    const blocks: JournalBlock[] = [{ id: 'first', type: 'text', text: '🌍 Paris' }, { id: 'image', type: 'image', assetId: 1 }, { id: 'empty', type: 'text', text: '' }, { id: 'code', type: 'code', title: 'Example', language: 'python', code: 'print(42)' }];
    const fragments = blockSearchFragments(blocks), text = [...blockSearchText(blocks)];
    expect(fragments.map((fragment) => fragment.id)).toEqual(['first', 'code']);
    for (const fragment of fragments) {
      expect(text.slice(fragment.start - 1, fragment.start - 1 + fragment.length).join('')).toBe(blockSearchText([blocks.find(block => block.id === fragment.id)!]));
      expect(fragment).not.toHaveProperty('text');
    }
  });
  it('preserves source parameters and safely encodes navigation targets', () => {
    const href = searchFocus('/study/book?unit=chapter&notes=material', 'block', 'block:with spaces');
    const url = new URL(href, 'http://localhost');
    expect(url.searchParams.get('unit')).toBe('chapter'); expect(url.searchParams.get('notes')).toBe('material');
    expect(url.searchParams.get('focus')).toBe('block:block:with spaces');
    expect(isSearchKind('card')).toBe(true); expect(isSearchKind('constructor')).toBe(false);
  });
});

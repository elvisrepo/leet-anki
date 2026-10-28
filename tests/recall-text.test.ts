import { describe, expect, it } from 'vitest';
import { parseRecallText } from '../lib/recall-text';
import { exportRecallText } from '../lib/recall-text-export';
import { recallDeckName, recallTags } from '../lib/recall-decks';
describe('Anki text interchange', () => {
  it('parses UTF-8 BOM, quoted multiline fields, commas and tabs using Papa Parse', () => {
    const result = parseRecallText('\uFEFFFront,Back,Deck,Tags\r\n"Why, now?","First\nsecond",DDIA,"replication consistency"');
    expect(result.header).toBe(true); expect(result.rows[0]).toEqual(['Why, now?', 'First\nsecond', 'DDIA', 'replication consistency']);
    expect(result.columns).toMatchObject({ question: 0, answer: 1, deck: 2, tags: 3 });
    expect(parseRecallText('A\tB\nC\tD', '\t', false).rows).toHaveLength(2);
  });
  it('understands Anki metadata without mistaking column names for card content', () => {
    const result = parseRecallText('#separator:Tab\n#html:true\n#deck:DDIA\n#tags:book\n#guid column:1\n#columns:GUID\tFront\tBack\nabc123\tQuestion\tAnswer');
    expect(result.header).toBe(false); expect(result.html).toBe(true); expect(result.defaultDeck).toBe('DDIA');
    expect(result.columns).toMatchObject({ question: 1, answer: 2, id: 0 }); expect(result.globalTags).toBe('book'); expect(result.rows).toHaveLength(1);
    expect(parseRecallText('#Why?\tBecause', '\t', false).rows[0][0]).toBe('#Why?');
  });
  it('exports basic cards with deck/tag directives, stable IDs, source links and escaped HTML', () => {
    const cards = [{ id: '123', question: 'a < b & "c"', answer: 'First\nsecond', deck: 'DDIA', tags: ['replication'], sourceHref: '/notes/abc?block=one' }];
    for (const format of ['csv', 'tsv'] as const) {
      const text = exportRecallText(cards, format, 'http://localhost:3000');
      const parsed = parseRecallText(text);
      expect(parsed.rows).toHaveLength(1); expect(parsed.columns.deck).toBe(2); expect(parsed.columns.tags).toBe(3);
      expect(parsed.rows[0][0]).toContain('a &lt; b &amp; &quot;c&quot;');
      expect(parsed.rows[0][1]).toContain('First<br>second'); expect(parsed.rows[0][1]).toContain('Open source');
      expect(parsed.rows[0][4]).toBe('leetanki:123'); expect(parsed.rows[0][5]).toBe('http://localhost:3000/notes/abc?block=one');
    }
  });
  it('validates deck names and tags and rejects malformed input', () => {
    expect(recallDeckName.parse(' DDIA   notes ')).toBe('DDIA notes');
    expect(recallDeckName.safeParse('bad\ndeck').success).toBe(false); expect(recallTags.parse(['Book', 'book'])).toEqual(['book']);
    expect(recallTags.safeParse(['two words']).success).toBe(false);
    expect(() => parseRecallText('"unclosed,field', ',')).toThrow();
  });
});

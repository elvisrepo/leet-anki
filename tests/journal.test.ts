import { describe, expect, it } from 'vitest';
import {
  composeActivityDraft,
  computeJournalMonth,
  entryPreview,
  MAX_BLOCKS,
  MAX_ENTRY_BYTES,
  monthKeyOf,
  newBoardBlock,
  newCodeBlock,
  newEmbedBlock,
  newImageBlock,
  newProblemBlock,
  newTextBlock,
  parseEmbed,
  serializedBlocksSize,
  shiftMonthKey,
  validateBlocks,
  type JournalBlock,
} from '../lib/journal';

describe('constructors', () => {
  it('creates blocks with unique ids and correct types', () => {
    const text = newTextBlock('hello');
    const board = newBoardBlock();
    const image = newImageBlock(7);
    const embed = newEmbedBlock('https://youtu.be/dQw4w9WgXcQ');
    const code = newCodeBlock('python', 'print(1)');
    const problem = newProblemBlock(42);

    expect(text).toMatchObject({ type: 'text', text: 'hello' });
    expect(board).toMatchObject({ type: 'board', scene: null });
    expect(image).toMatchObject({ type: 'image', assetId: 7 });
    expect(embed).toMatchObject({ type: 'embed', url: 'https://youtu.be/dQw4w9WgXcQ' });
    expect(code).toMatchObject({ type: 'code', language: 'python', code: 'print(1)' });
    expect(problem).toMatchObject({ type: 'problem', problemId: 42 });

    const ids = [text.id, board.id, image.id, embed.id, code.id, problem.id];
    expect(new Set(ids).size).toBe(6);
    expect(newCodeBlock().language).toBe('plaintext');
  });
});

describe('parseEmbed', () => {
  it('parses YouTube URL shapes', () => {
    expect(parseEmbed('https://youtu.be/dQw4w9WgXcQ')).toEqual({
      kind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    });
    expect(parseEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s')).toEqual({
      kind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    });
    expect(parseEmbed('https://m.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
      kind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    });
    expect(parseEmbed('https://youtube.com/shorts/dQw4w9WgXcQ')).toEqual({
      kind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    });
    expect(parseEmbed('https://music.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
      kind: 'youtube',
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
    });
  });

  it('parses Vimeo URLs', () => {
    expect(parseEmbed('https://vimeo.com/123456789')).toEqual({
      kind: 'vimeo',
      embedUrl: 'https://player.vimeo.com/video/123456789',
    });
  });

  it('rejects unsupported or malformed URLs', () => {
    expect(parseEmbed('not a url')).toBeNull();
    expect(parseEmbed('ftp://youtu.be/dQw4w9WgXcQ')).toBeNull();
    expect(parseEmbed('https://youtube.com/@somechannel')).toBeNull();
    expect(parseEmbed('https://vimeo.com/notanid')).toBeNull();
    expect(parseEmbed('https://example.com/video')).toBeNull();
    expect(parseEmbed('https://youtu.be/')).toBeNull();
  });
});

describe('validateBlocks', () => {
  it('accepts a roundtrip of all block types', () => {
    const blocks: JournalBlock[] = [
      newTextBlock('notes'),
      newCodeBlock('typescript', 'const x = 1;'),
      newBoardBlock(),
      newImageBlock(1),
      newEmbedBlock('https://youtu.be/dQw4w9WgXcQ'),
      newProblemBlock(3),
    ];
    const result = validateBlocks(blocks);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.blocks).toEqual(blocks);
  });

  it('accepts a board with a scene and a null scene', () => {
    expect(validateBlocks([{ id: 'a', type: 'board', scene: null }]).ok).toBe(true);
    expect(
      validateBlocks([{ id: 'a', type: 'board', scene: { elements: [], version: 2 } }]).ok,
    ).toBe(true);
  });

  it('rejects malformed inputs', () => {
    expect(validateBlocks('nope').ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'diagram' }]).ok).toBe(false);
    expect(validateBlocks([{ type: 'text', text: 'no id' }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'text', text: 5 }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'board', scene: [1, 2] }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'image', assetId: 0 }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'image', assetId: 1.5 }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'embed', url: 42 }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'code', language: 7, code: '' }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'code', language: 'x'.repeat(25), code: '' }]).ok).toBe(
      false,
    );
    expect(validateBlocks([{ id: 'a', type: 'code', language: 'python', code: 5 }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'problem', problemId: 'two-sum' }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'problem', problemId: 0 }]).ok).toBe(false);
    expect(validateBlocks([{ id: 'a', type: 'problem', problemId: 2.5 }]).ok).toBe(false);
  });

  it('enforces caps', () => {
    const many = Array.from({ length: MAX_BLOCKS + 1 }, (_, i) => newTextBlock(`t${i}`));
    expect(validateBlocks(many).ok).toBe(false);

    const longText = [{ id: 'a', type: 'text', text: 'x'.repeat(200_001) }];
    expect(validateBlocks(longText).ok).toBe(false);

    const longUrl = [{ id: 'a', type: 'embed', url: `https://x.co/${'a'.repeat(2100)}` }];
    expect(validateBlocks(longUrl).ok).toBe(false);

    const longCode = [{ id: 'a', type: 'code', language: 'python', code: 'x'.repeat(50_001) }];
    expect(validateBlocks(longCode).ok).toBe(false);
    expect(
      validateBlocks([{ id: 'a', type: 'code', language: 'x'.repeat(24), code: '' }]).ok,
    ).toBe(true);
  });

  it('counts embedded drawing images toward the combined save limit', () => {
    const drawing = (id: string, data: string) => ({
      id,
      type: 'board' as const,
      scene: { elements: [], files: { image: { dataURL: `data:image/png;base64,${data}` } } },
    });
    const first = drawing('first', 'a'.repeat(3_500_000));
    const second = drawing('second', 'b'.repeat(3_500_000));
    const remaining = MAX_ENTRY_BYTES - JSON.stringify([first, second, drawing('third', '')]).length;
    const atLimit = [first, second, drawing('third', 'c'.repeat(remaining))];
    expect(serializedBlocksSize(atLimit)).toBe(MAX_ENTRY_BYTES);
    expect(validateBlocks(atLimit).ok).toBe(true);

    const overLimit = [first, second, drawing('third', 'c'.repeat(remaining + 1))];
    expect(serializedBlocksSize(overLimit)).toBe(MAX_ENTRY_BYTES + 1);
    expect(validateBlocks(overLimit)).toMatchObject({ ok: false, error: expect.stringContaining('10 MB save limit') });
  });
});

describe('composeActivityDraft', () => {
  it('returns empty string without attempts', () => {
    expect(composeActivityDraft({ attempts: [], totalMinutes: 0, successStreak: 0 })).toBe('');
  });

  it('composes a single-problem line', () => {
    expect(
      composeActivityDraft({
        attempts: [{ title: 'Two Sum', outcome: 'independent' }],
        totalMinutes: 42,
        successStreak: 3,
      }),
    ).toBe('1 problem: Two Sum (solved) · 42 min logged · streak 3.');
  });

  it('truncates long lists and omits zero values', () => {
    const attempts = Array.from({ length: 8 }, (_, i) => ({
      title: `Problem ${i + 1}`,
      outcome: 'hints',
    }));
    const line = composeActivityDraft({ attempts, totalMinutes: 0, successStreak: 1 });
    expect(line).toContain('8 problems:');
    expect(line).toContain('and 2 more');
    expect(line).not.toContain('min logged');
    expect(line).not.toContain('streak');
  });
});

describe('entryPreview', () => {
  it('prefers the first non-empty text block', () => {
    const blocks = [newBoardBlock(), newTextBlock('  Line one\nline two  '), newTextBlock('x')];
    expect(entryPreview(blocks)).toBe('Line one line two');
  });

  it('truncates with an ellipsis', () => {
    const blocks = [newTextBlock('y'.repeat(300))];
    const preview = entryPreview(blocks, 20);
    expect(preview).toHaveLength(20);
    expect(preview.endsWith('…')).toBe(true);
  });

  it('falls back to block-type labels', () => {
    expect(entryPreview([newBoardBlock()])).toBe('Drawing');
    expect(entryPreview([newImageBlock(1)])).toBe('Image');
    expect(entryPreview([newEmbedBlock('https://youtu.be/x')])).toBe('Embedded video');
    expect(entryPreview([newCodeBlock('python', 'print(1)')])).toBe('Code snippet');
    expect(entryPreview([newProblemBlock(3)])).toBe('Linked problem');
    expect(entryPreview([])).toBe('');
  });
});

describe('journal calendar', () => {
  it('derives month keys and shifts across year boundaries', () => {
    expect(monthKeyOf('2026-10-18')).toBe('2026-10');
    expect(shiftMonthKey('2026-10', 1)).toBe('2026-11');
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
  });

  it('builds a Monday-first grid with counts and flags', () => {
    const month = computeJournalMonth('2026-10', '2026-10-18', [
      '2026-10-18',
      '2026-10-18',
      '2026-10-05',
      '2026-09-30',
    ]);
    expect(month.label).toBe('October 2026');
    expect(month.leadingBlanks).toBe(3);
    expect(month.days).toHaveLength(31);

    const fifth = month.days.find((d) => d.date === '2026-10-05')!;
    expect(fifth.entryCount).toBe(1);
    expect(fifth.isToday).toBe(false);
    expect(fifth.isFuture).toBe(false);

    const today = month.days.find((d) => d.date === '2026-10-18')!;
    expect(today.entryCount).toBe(2);
    expect(today.isToday).toBe(true);
    expect(today.isFuture).toBe(false);

    const tomorrow = month.days.find((d) => d.date === '2026-10-19')!;
    expect(tomorrow.entryCount).toBe(0);
    expect(tomorrow.isFuture).toBe(true);

    expect(month.days[0]).toMatchObject({ date: '2026-10-01', dayOfMonth: 1, entryCount: 0 });
  });

  it('handles leap Februaries and neighboring-month dates', () => {
    const month = computeJournalMonth('2028-02', '2028-02-10', ['2028-02-29', '2028-03-02']);
    expect(month.days).toHaveLength(29);
    expect(month.days.at(-1)).toMatchObject({ date: '2028-02-29', entryCount: 1 });
  });
});

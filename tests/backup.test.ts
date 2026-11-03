import { describe, expect, it } from 'vitest';
import {
  parseAndValidate,
  summarize,
  validateExport,
  type ExportPayload,
} from '../lib/backup';

export function samplePayload(): ExportPayload {
  return {
    version: 1,
    exportedAt: '2026-10-16T12:00:00.000Z',
    settings: { timezone: 'Europe/Rome', dailyNewTarget: 2, dailyReviewCap: 20, theme: 'dark' },
    progress: [
      {
        problemSlug: 'two-sum',
        status: 'mastered',
        nextReviewDate: '2026-11-01',
        successStreak: 3,
        totalAttempts: 4,
        lastOutcome: 'independent',
        solvedAt: '2026-10-01T10:00:00.000Z',
        firstAttemptAt: '2026-09-20T09:00:00.000Z',
        lastAttemptAt: '2026-10-01T10:00:00.000Z',
        keyInsight: 'hash map',
        commonMistake: null,
        notes: null,
      },
    ],
    attempts: [
      {
        problemSlug: 'two-sum',
        attemptedAt: '2026-10-01T10:00:00.000Z',
        studyDate: '2026-10-01',
        outcome: 'independent',
        durationSeconds: 600,
        notes: 'clean',
      },
    ],
  };
}

describe('validateExport', () => {
  it('accepts older notes without pins and validates saved pin flags', () => {
    const note = { id: 'pin-test', title: 'Pinned note', folder: '', tags: [], blocks: [], createdAt: '2026-10-24T00:00:00Z', updatedAt: '2026-10-24T00:00:00Z' };
    for (const row of [note, { ...note, pinned: true }, { ...note, pinned: false }]) expect(validateExport({ ...samplePayload(), knowledgeNotes: [row] }).ok).toBe(true);
    expect(validateExport({ ...samplePayload(), knowledgeNotes: [{ ...note, pinned: 'yes' }] }).ok).toBe(false);
  });
  it('accepts a well-formed payload', () => {
    const result = validateExport(samplePayload());
    expect(result.ok).toBe(true);
  });

  it('accepts an empty-but-valid payload', () => {
    const result = validateExport({ ...samplePayload(), progress: [], attempts: [] });
    expect(result.ok).toBe(true);
  });

  it('rejects non-objects and bad versions', () => {
    expect(validateExport(null).ok).toBe(false);
    expect(validateExport([1, 2]).ok).toBe(false);
    expect(validateExport({ ...samplePayload(), version: 2 }).ok).toBe(false);
  });

  it('rejects malformed progress rows', () => {
    const payload = samplePayload();
    const bad = { ...payload, progress: [{ ...payload.progress[0], status: 'weird' }] };
    const result = validateExport(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toContain('status');
  });

  it('rejects bad dates and outcomes in attempts', () => {
    const payload = samplePayload();
    const bad = { ...payload, attempts: [{ ...payload.attempts[0], studyDate: '10/01/2026' }] };
    const result = validateExport(bad);
    expect(result.ok).toBe(false);

    const badOutcome = { ...payload, attempts: [{ ...payload.attempts[0], outcome: 'nope' }] };
    expect(validateExport(badOutcome).ok).toBe(false);
  });

  it('rejects a missing settings object', () => {
    const rest: Record<string, unknown> = { ...samplePayload() };
    delete rest.settings;
    expect(validateExport(rest).ok).toBe(false);
  });

  it('caps the error list and keeps going', () => {
    const payload = samplePayload();
    const many = Array.from({ length: 50 }, () => ({ problemSlug: 1 }));
    const result = validateExport({ ...payload, progress: many });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeLessThanOrEqual(20);
  });

  it('accepts design boards and only validates them when present', () => {
    const withBoards = {
      ...samplePayload(),
      designBoards: [
        {
          problemSlug: 'design-url-shortener',
          scene: { type: 'excalidraw', version: 2, elements: [{ id: 'rect-1' }] },
          updatedAt: '2026-10-17T10:00:00.000Z',
        },
      ],
    };
    const result = validateExport(withBoards);
    expect(result.ok).toBe(true);
    if (result.ok) expect(summarize(result.payload).boards).toBe(1);
  });

  it('rejects malformed design board rows', () => {
    const base = samplePayload();
    const badScene = {
      ...base,
      designBoards: [{ problemSlug: 'x', scene: 'nope', updatedAt: '2026-10-17T10:00:00.000Z' }],
    };
    const sceneResult = validateExport(badScene);
    expect(sceneResult.ok).toBe(false);
    if (!sceneResult.ok) expect(sceneResult.errors.join(' ')).toContain('scene must be an object');

    const badDate = {
      ...base,
      designBoards: [{ problemSlug: 'x', scene: {}, updatedAt: 'yesterday' }],
    };
    const dateResult = validateExport(badDate);
    expect(dateResult.ok).toBe(false);
    if (!dateResult.ok) expect(dateResult.errors.join(' ')).toContain('updatedAt');

    const notArray = { ...base, designBoards: 'x' };
    expect(validateExport(notArray).ok).toBe(false);
  });

  it('accepts audio on attempts and rejects malformed audio', () => {
    const bytes = Buffer.from('fake-webm-audio').toString('base64');
    const withAudio = {
      ...samplePayload(),
      attempts: [
        {
          ...samplePayload().attempts[0],
          audio: { mimeType: 'audio/webm;codecs=opus', durationSeconds: 90, bytes },
        },
      ],
    };
    const accepted = validateExport(withAudio);
    expect(accepted.ok).toBe(true);

    const badMime = {
      ...withAudio,
      attempts: [
        {
          ...withAudio.attempts[0],
          audio: { ...withAudio.attempts[0].audio, mimeType: 'video/webm' },
        },
      ],
    };
    expect(validateExport(badMime).ok).toBe(false);

    const badDuration = {
      ...withAudio,
      attempts: [
        {
          ...withAudio.attempts[0],
          audio: { ...withAudio.attempts[0].audio, durationSeconds: 0 },
        },
      ],
    };
    expect(validateExport(badDuration).ok).toBe(false);

    const badBytes = {
      ...withAudio,
      attempts: [
        {
          ...withAudio.attempts[0],
          audio: { ...withAudio.attempts[0].audio, bytes: 'not base64!!' },
        },
      ],
    };
    expect(validateExport(badBytes).ok).toBe(false);
  });

  it('rejects board scenes over the 4MB cap', () => {
    const payload = {
      ...samplePayload(),
      designBoards: [
        {
          problemSlug: 'x',
          scene: { blob: 'a'.repeat(4_000_001) },
          updatedAt: '2026-10-17T10:00:00.000Z',
        },
      ],
    };
    const result = validateExport(payload);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toContain('4MB');
  });
});

describe('journal entries in backups', () => {
  const withJournal = () => ({
    ...samplePayload(),
    journalEntries: [
      {
        entryDate: '2026-10-18',
        title: 'Two Sum notes',
        blocks: [
          { id: 't1', type: 'text', text: 'hello' },
          { id: 'i1', type: 'image', assetId: 3 },
        ],
        createdAt: '2026-10-18T08:00:00.000Z',
        updatedAt: '2026-10-18T09:00:00.000Z',
      },
    ],
    journalAssets: {
      '3': { mimeType: 'image/png', bytes: Buffer.from('png-bytes').toString('base64') },
    },
  });

  it('accepts journal entries with embedded images and summarizes them', () => {
    const result = validateExport(withJournal());
    expect(result.ok).toBe(true);
    if (result.ok) expect(summarize(result.payload).journalEntries).toBe(1);
  });

  it('reports journalEntries as undefined for older backups', () => {
    const summary = summarize(samplePayload());
    expect(summary.journalEntries).toBeUndefined();
    expect(summary.boards).toBeUndefined();
  });

  it('rejects malformed journal rows', () => {
    const base = withJournal();
    const badDate = {
      ...base,
      journalEntries: [{ ...base.journalEntries[0], entryDate: 'yesterday' }],
    };
    expect(validateExport(badDate).ok).toBe(false);

    const badBlocks = { ...base, journalEntries: [{ ...base.journalEntries[0], blocks: 'x' }] };
    const blocksResult = validateExport(badBlocks);
    expect(blocksResult.ok).toBe(false);
    if (!blocksResult.ok) expect(blocksResult.errors.join(' ')).toContain('blocks');

    const badTitle = { ...base, journalEntries: [{ ...base.journalEntries[0], title: 5 }] };
    expect(validateExport(badTitle).ok).toBe(false);

    const notArray = { ...base, journalEntries: 'x' };
    expect(validateExport(notArray).ok).toBe(false);
  });

  it('rejects image blocks whose asset is missing from the backup', () => {
    const base = withJournal();
    const result = validateExport({ ...base, journalAssets: {} });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join(' ')).toContain('missing image asset 3');
  });

  it('rejects invalid assets', () => {
    const base = withJournal();
    expect(
      validateExport({
        ...base,
        journalAssets: { '3': { mimeType: 'text/plain', bytes: 'aGk=' } },
      }).ok,
    ).toBe(false);
    expect(
      validateExport({
        ...base,
        journalAssets: { '3': { mimeType: 'image/png', bytes: 'not base64!!' } },
      }).ok,
    ).toBe(false);
    expect(
      validateExport({
        ...base,
        journalAssets: { '3': { mimeType: 'image/png', bytes: 'abc' } },
      }).ok,
    ).toBe(false);
    expect(
      validateExport({
        ...base,
        journalAssets: { notanid: { mimeType: 'image/png', bytes: 'aGk=' } },
      }).ok,
    ).toBe(false);
  });
});

describe('parseAndValidate', () => {
  it('handles invalid JSON', () => {
    const result = parseAndValidate('{oops');
    expect(result).toEqual({ ok: false, errors: ['Not valid JSON'] });
  });

  it('round-trips a serialized payload', () => {
    const result = parseAndValidate(JSON.stringify(samplePayload()));
    expect(result.ok).toBe(true);
  });
});

describe('summarize', () => {
  it('counts rows', () => {
    const summary = summarize(samplePayload());
    expect(summary).toEqual({
      progress: 1,
      attempts: 1,
      boards: undefined,
      settings: samplePayload().settings,
    });
  });

  it('reports boards as undefined for backups that predate them', () => {
    expect(summarize(samplePayload()).boards).toBeUndefined();
    const withBoards = {
      ...samplePayload(),
      designBoards: [
        { problemSlug: 'a', scene: {}, updatedAt: '2026-10-17T10:00:00.000Z' },
        { problemSlug: 'b', scene: {}, updatedAt: '2026-10-17T11:00:00.000Z' },
      ],
    };
    expect(summarize(withBoards).boards).toBe(2);
  });
});

it('retains a notes-format marker while accepting old backups without one',()=>{
  const payload=samplePayload();payload.progress[0].notes='**Rich notes**';payload.progress[0].notesFormat='markdown';payload.progress[0].status='not_started';
  expect(validateExport(payload).ok).toBe(true);
  expect(validateExport({...payload,progress:[{...payload.progress[0],notesFormat:'html'}]}).ok).toBe(false);
});

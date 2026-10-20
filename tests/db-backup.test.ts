import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BACKUP_NAME_PATTERN, backupPath, listBackups } from '../lib/db-backup';

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'leet-anki-backup-'));
  await writeFile(join(dir, 'leet_anki-2026-10-19-120000.dump'), Buffer.alloc(10));
  await writeFile(join(dir, 'leet_anki-2026-10-20-090000.dump'), Buffer.alloc(25));
  await writeFile(join(dir, 'notes.txt'), 'ignored');
  await writeFile(join(dir, 'leet_anki-2026-10-20-0900.dump'), 'wrong shape');
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('BACKUP_NAME_PATTERN', () => {
  it('accepts timestamped dump names only', () => {
    expect(BACKUP_NAME_PATTERN.test('leet_anki-2026-10-20-120000.dump')).toBe(true);
    expect(BACKUP_NAME_PATTERN.test('leet_anki-2026-10-20-1200.dump')).toBe(false);
    expect(BACKUP_NAME_PATTERN.test('leet_anki.dump')).toBe(false);
    expect(BACKUP_NAME_PATTERN.test('../leet_anki-2026-10-20-120000.dump')).toBe(false);
    expect(BACKUP_NAME_PATTERN.test('leet_anki-2026-10-20-120000.dump.exe')).toBe(false);
  });
});

describe('backupPath', () => {
  it('joins valid names inside the backup directory', () => {
    expect(backupPath('leet_anki-2026-10-20-120000.dump', dir)).toBe(
      join(dir, 'leet_anki-2026-10-20-120000.dump'),
    );
  });

  it('rejects traversal and unknown names', () => {
    expect(backupPath('../../etc/passwd', dir)).toBeNull();
    expect(backupPath('leet_anki-2026-10-20-120000.dump/../x', dir)).toBeNull();
    expect(backupPath('other.dump', dir)).toBeNull();
  });
});

describe('listBackups', () => {
  it('returns matching dumps newest first with sizes', async () => {
    const files = await listBackups(dir);
    expect(files.map((f) => f.name)).toEqual([
      'leet_anki-2026-10-20-090000.dump',
      'leet_anki-2026-10-19-120000.dump',
    ]);
    expect(files[0].bytes).toBe(25);
    expect(files[1].bytes).toBe(10);
  });

  it('returns an empty list for a missing directory', async () => {
    expect(await listBackups(join(dir, 'nope'))).toEqual([]);
  });
});

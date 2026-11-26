import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

export const BACKUP_NAME_PATTERN = /^leet_anki-\d{4}-\d{2}-\d{2}-\d{6}\.dump$/;

export interface BackupFile {
  name: string;
  bytes: number;
  createdAt: string;
}

function config() {
  return {
    container: process.env.DB_CONTAINER ?? 'leet-anki-db',
    user: process.env.DB_USER ?? 'leet',
    name: process.env.DB_NAME ?? 'leet_anki',
    dir: process.env.BACKUP_DIR ?? 'backups',
    keep: Number(process.env.BACKUP_KEEP ?? 14),
  };
}

export function backupDir(): string {
  return config().dir;
}

function stamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-') +
    '-' +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

function failure(stderr: string, fallback: string): Error {
  const detail = stderr.trim().split('\n').filter(Boolean).slice(-1)[0];
  return new Error(detail ? `${fallback}: ${detail}` : fallback);
}

async function run(
  tool: 'pg_dump' | 'pg_restore',
  args: string[],
  options: { input?: string; onStdout?: (stream: NodeJS.ReadableStream) => Promise<void> } = {},
): Promise<void> {
  const bin = process.env.LEETANKI_PG_BIN;
  const managed = bin ? new URL(process.env.DATABASE_URL ?? '') : null;
  const executable = bin ? join(bin, `${tool}.exe`) : 'docker';
  const toolArgs = managed
    ? ['-h', managed.hostname, '-p', managed.port, ...args]
    : ['exec', '-i', config().container, tool, ...args];
  const child = spawn(executable, toolArgs, {
    windowsHide: true,
    env: managed ? { ...process.env, PGPASSWORD: decodeURIComponent(managed.password) } : process.env,
    stdio: [options.input ? 'pipe' : 'ignore', options.onStdout ? 'pipe' : 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const exited = new Promise<void>((resolve, reject) => {
    child.on('error', (error) => {
      reject(
        (error as NodeJS.ErrnoException).code === 'ENOENT'
          ? new Error(managed ? `The bundled ${tool} executable is unavailable.` : 'Docker CLI is not available on this machine.')
          : error,
      );
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(failure(stderr, `${tool} exited with code ${code}`));
    });
  });
  const work: Promise<void>[] = [exited];
  if (options.input) {
    work.push(pipeline(createReadStream(options.input), child.stdin!));
  }
  if (options.onStdout) {
    work.push(options.onStdout(child.stdout!));
  }
  await Promise.all(work);
}

export function backupPath(name: string, dir = backupDir()): string | null {
  return BACKUP_NAME_PATTERN.test(name) ? join(dir, name) : null;
}

export async function listBackups(dir = backupDir()): Promise<BackupFile[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const dumps = names.filter((name) => BACKUP_NAME_PATTERN.test(name)).sort().reverse();
  return Promise.all(
    dumps.map(async (name) => {
      const info = await stat(join(dir, name));
      return { name, bytes: info.size, createdAt: info.mtime.toISOString() };
    }),
  );
}

export async function createBackup(): Promise<BackupFile> {
  const { user, name: database, dir, keep } = config();
  await mkdir(dir, { recursive: true });
  const name = `leet_anki-${stamp()}.dump`;
  const path = join(dir, name);
  try {
    await run('pg_dump', ['-U', user, '-d', database, '-Fc'], {
      onStdout: (stream) => pipeline(stream, createWriteStream(path)),
    });
  } catch (error) {
    await unlink(path).catch(() => {});
    throw error;
  }

  const stale = (await listBackups(dir)).slice(keep);
  for (const file of stale) await unlink(join(dir, file.name)).catch(() => {});

  const info = await stat(path);
  return { name, bytes: info.size, createdAt: info.mtime.toISOString() };
}

export async function restoreBackup(name: string, dir = backupDir()): Promise<void> {
  const { user, name: database } = config();
  const path = backupPath(name, dir);
  if (!path) throw new Error('Unknown backup file.');
  try {
    await access(path);
  } catch {
    throw new Error('Backup file not found on disk.');
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to coordinate restore with the AI review worker.');
  if (decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1)) !== database) throw new Error('DB_NAME must match DATABASE_URL before restoring the database.');
  const { default: postgres } = await import('postgres');
  const restoreClient = postgres(process.env.DATABASE_URL, { max: 1 });
  try { await restoreClient.begin(async (tx) => {
    // Hold the review queue lock across pg_restore and pending-job normalization.
    // No application table is read before restore, avoiding table-lock deadlocks.
    await tx`select pg_advisory_xact_lock(847216392)`;
    await run(
      'pg_restore',
      [
        '-U', user, '-d', database,
        '--clean', '--if-exists', '--single-transaction', '--no-owner',
      ],
      { input: path },
    );
    await tx.unsafe(`do $$ begin
      if to_regclass('public.attempt_insights') is not null then
        update attempt_insights set status = 'failed', error = 'Interrupted by database restore. Generate another review explicitly to continue.', claim_token = null, lease_until = null, finished_at = now() where status in ('queued', 'running');
      end if;
    end $$`);
  }); } finally { await restoreClient.end(); }
}

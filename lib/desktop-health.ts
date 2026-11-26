import { access, readFile, stat, statfs } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { recordingDirectory } from './recording-storage';
import { studyDirectory } from './study-storage';
import { validBuild } from '../desktop/launch-config.mjs';

export type CheckState = 'ok' | 'warning' | 'error' | 'unknown';
export type HealthCheck = { status: CheckState; message: string; lastSuccessAt?: string | null };
export type StorageCheck = HealthCheck & { label: string; path: string; freeBytes: number | null; totalBytes: number | null };
export type HealthReport = {
  checkedAt: string;
  database: HealthCheck;
  workers: { ai: HealthCheck; journal: HealthCheck };
  storage: StorageCheck[];
  build: HealthCheck & { running: string | null; selected: string | null };
};

export async function databaseHealth(url = process.env.DATABASE_URL): Promise<HealthCheck> {
  if (!url) return { status: 'error', message: 'Database is not configured. Set DATABASE_URL and restart the app.' };
  let client: ReturnType<typeof postgres> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    client = postgres(url, { max: 1, connect_timeout: 2, idle_timeout: 1, prepare: false, connection: { statement_timeout: 2000 } });
    await Promise.race([client`select 1`, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 3000); })]);
    return { status: 'ok', message: 'PostgreSQL is reachable.' };
  } catch { return { status: 'error', message: 'Cannot reach PostgreSQL. Check that the database service is running and the connection settings are correct.' }; }
  finally { clearTimeout(timer); await client?.end({ timeout: 0 }).catch(() => {}); }
}

type WorkerRow = { state?: string; seenAt?: number; lastSuccessAt?: number | null };
export function workerCheck(row?: WorkerRow, hostSeenAt?: number, now = Date.now()): HealthCheck {
  if (!row || !Number.isFinite(hostSeenAt) || !Number.isFinite(row.seenAt)) return { status: 'unknown', message: 'No supervisor status. Restart using the desktop icon, npm run dev, or npm start.' };
  const lastSuccessAt = typeof row.lastSuccessAt === 'number' && Number.isFinite(row.lastSuccessAt) && row.lastSuccessAt > 0 && row.lastSuccessAt <= now ? new Date(row.lastSuccessAt).toISOString() : null;
  if (now - hostSeenAt! > 20_000 || hostSeenAt! > now + 5000) return { status: 'unknown', message: 'The app supervisor has stopped reporting. Reopen the app.', lastSuccessAt };
  if (row.state === 'disabled') return { status: 'warning', message: 'Disabled: no Gemini API key is configured.', lastSuccessAt };
  if (row.state === 'stopped') return { status: 'error', message: 'Worker stopped. Reopen the app and check its log.', lastSuccessAt };
  if (now - row.seenAt! > 35_000 || row.seenAt! > now + 5000) return { status: 'error', message: 'Worker heartbeat is stale. Check the log or reopen the app.', lastSuccessAt };
  if (row.state === 'error') return { status: 'error', message: 'Last worker check failed. Check the database and diagnostic log.', lastSuccessAt };
  if (row.state === 'starting') return { status: 'warning', message: 'Worker is starting. Check again shortly.', lastSuccessAt };
  if (row.state === 'working') return { status: 'ok', message: 'Running; currently processing work.', lastSuccessAt };
  if (row.state === 'ready') return { status: 'ok', message: 'Running; last check completed successfully.', lastSuccessAt };
  return { status: 'unknown', message: 'Worker status is unavailable.', lastSuccessAt };
}

async function workerHealth(): Promise<HealthReport['workers']> {
  try {
    const file = process.env.LEETANKI_RUNTIME_STATUS_FILE;
    if (!file || (await stat(file)).size > 32_000) throw new Error('missing status');
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (data.version !== 1) throw new Error('invalid status');
    return { ai: workerCheck(data.workers?.ai, data.seenAt), journal: workerCheck(data.workers?.journal, data.seenAt) };
  } catch { return { ai: workerCheck(), journal: workerCheck() }; }
}

export async function storageHealth(label: string, directory: string): Promise<StorageCheck> {
  const result = { label, path: directory, freeBytes: null, totalBytes: null };
  try {
    let existing = directory, missing = false;
    while (true) {
      try { if (!(await stat(existing)).isDirectory()) throw new Error('not a directory'); break; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || path.dirname(existing) === existing) throw error;
        missing = true; existing = path.dirname(existing);
      }
    }
    const [disk] = await Promise.all([statfs(existing), access(existing, constants.W_OK | constants.X_OK)]);
    const freeBytes = disk.bavail * disk.bsize, totalBytes = disk.blocks * disk.bsize;
    const status = freeBytes < 512 * 1024 ** 2 ? 'error' : freeBytes < 2 * 1024 ** 3 ? 'warning' : 'ok';
    const message = status === 'error' ? 'Very low space. Free space before saving more recordings or PDFs.' : status === 'warning' ? 'Low free space. Clear space before a long recording.' : missing ? 'Writable storage is available; the directory will be created on first upload.' : 'Storage is accessible and writable.';
    return { ...result, status, message, freeBytes, totalBytes };
  } catch { return { ...result, status: 'error', message: 'Storage cannot be accessed or written. Check its location and folder permissions.' }; }
}

export async function buildHealth(): Promise<HealthReport['build']> {
  const running = process.env.LEETANKI_DESKTOP_BUILD || null;
  if (process.env.LEETANKI_PACKAGED_WINDOWS === '1' && running) {
    return { status: 'ok', running, selected: running, message: 'Running the installed Windows version.' };
  }
  let selected: string | null = null;
  try {
    const value = JSON.parse(await readFile(path.join(process.cwd(), '.desktop-builds/current.json'), 'utf8'));
    if (validBuild(value.build)) selected = value.build;
  } catch { /* An unbuilt development checkout is valid. */ }
  if (!running) return { status: 'unknown', running, selected, message: 'Development server. Open the desktop icon for the selected production build.' };
  if (!selected) return { status: 'warning', running, selected, message: 'No selected release could be read. Check Desktop updates.' };
  return { status: running === selected ? 'ok' : 'warning', running, selected, message: running === selected ? 'Running the selected production build.' : 'A different build is selected. Close and reopen LeetAnki to load it.' };
}

export async function desktopHealth(): Promise<HealthReport> {
  const [database, workers, storage, build] = await Promise.all([
    databaseHealth(), workerHealth(), Promise.all([storageHealth('Recordings', recordingDirectory()), storageHealth('Study PDFs', studyDirectory())]), buildHealth(),
  ]);
  return { checkedAt: new Date().toISOString(), database, workers, storage, build };
}

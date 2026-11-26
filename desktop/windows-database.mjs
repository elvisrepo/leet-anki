import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { access, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
export const windowsDbName = 'postgres';
export const windowsDbUser = 'leetanki';

function localPort() {
  return new Promise((resolve, reject) => {
    const socket = createServer();
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const { port } = socket.address();
      socket.close(error => error ? reject(error) : resolve(port));
    });
  });
}

export function windowsDatabase({ postgresDir, dataDir, password, log, logFile }) {
  const bin = path.join(postgresDir, 'bin');
  const cluster = path.join(dataDir, 'postgresql-16');
  const run = async (tool, args, timeout = 65_000) => {
    const { stdout, stderr } = await execute(path.join(bin, `${tool}.exe`), args, { windowsHide: true, timeout });
    if (stderr) log(stderr);
    return stdout;
  };
  async function init() {
    if (await access(cluster).then(() => true, error => {
      if (error.code === 'ENOENT') return false;
      throw error;
    })) return;
    const staging = await mkdtemp(path.join(dataDir, 'postgres-init-'));
    try {
      const secret = path.join(staging, 'password');
      await writeFile(secret, `${password}\n`);
      const newCluster = path.join(staging, 'cluster');
      await run('initdb', ['-D', newCluster, '-U', windowsDbUser, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C', `--pwfile=${secret}`]);
      await rename(newCluster, cluster);
    } finally { await rm(staging, { recursive: true, force: true }); }
  }
  async function running() {
    try { await run('pg_ctl', ['status', '-D', cluster]); return true; }
    catch (error) {
      if (error.code === 3) return false;
      throw error;
    }
  }
  async function stop() {
    if (await running()) await run('pg_ctl', ['stop', '-D', cluster, '-m', 'fast', '-w', '-t', '60']);
  }
  return {
    bin,
    stop,
    async start() {
      await mkdir(dataDir, { recursive: true });
      await init();
      // Recover our cluster if the previous desktop process was terminated abruptly.
      await stop();
      const port = await localPort();
      await run('pg_ctl', ['start', '-D', cluster, '-l', logFile, '-o', `-h 127.0.0.1 -p ${port}`, '-w', '-t', '60']);
      return `postgres://${windowsDbUser}:${password}@127.0.0.1:${port}/${windowsDbName}`;
    },
  };
}

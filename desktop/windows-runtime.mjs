import { app, utilityProcess } from 'electron';
import { randomBytes } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseEnv } from 'node:util';
import { matchesHost } from './launch-config.mjs';
import { runtimeStatus } from './runtime-status.mjs';
import { windowsDatabase, windowsDbName, windowsDbUser } from './windows-database.mjs';

export const windowsOrigin = 'http://127.0.0.1:3210';

export function windowsRuntime() {
  const version = app.getVersion();
  const root = path.join(process.resourcesPath, 'workspace');
  const data = path.join(app.getPath('userData'), 'workspace-data');
  const logFile = path.join(data, 'desktop.log');
  const children = new Map();
  let health, db, stopping = false, serverExited = false;
  const log = value => { try { appendFileSync(logFile, value); } catch { /* Logs are best effort. */ } };

  function run(module, env, name) {
    const child = utilityProcess.fork(path.join(root, module), [], { cwd: root, env, stdio: 'pipe', serviceName: name });
    const done = new Promise(resolve => child.once('exit', code => {
      children.delete(child);
      log(`[${name}] Process exited (${code}).\n`);
      resolve(code);
    }));
    children.set(child, done);
    child.stdout?.on('data', log);
    child.stderr?.on('data', log);
    child.on('error', (_type, location, report) => log(`[${name}] ${location}: ${report}\n`));
    return { child, done };
  }

  return {
    logFile,
    log,
    async start() {
      await mkdir(data, { recursive: true });
      await rename(logFile, `${logFile}.previous`).catch(error => { if (error.code !== 'ENOENT') throw error; });
      log(`Starting LeetAnki ${version}.\n`);
      const secretFile = path.join(data, 'database-password');
      let password;
      try { password = (await readFile(secretFile, 'utf8')).trim(); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        password = randomBytes(32).toString('hex');
        await writeFile(`${secretFile}.tmp`, password);
        await rename(`${secretFile}.tmp`, secretFile);
      }
      if (!/^[a-f0-9]{64}$/.test(password)) throw new Error('The local PostgreSQL password file is invalid.');
      const passcode = randomBytes(32).toString('hex');
      db = windowsDatabase({ postgresDir: path.join(process.resourcesPath, 'postgresql'), dataDir: data, password, log,
        logFile: path.join(data, 'postgresql.log') });
      const databaseUrl = await db.start();
      let settings = {};
      try { settings = parseEnv(await readFile(path.join(data, 'settings.env'), 'utf8')); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      health = runtimeStatus(data);
      const env = {
        ...process.env, NODE_ENV: 'production', DATABASE_URL: databaseUrl, APP_PASSCODE: passcode,
        GEMINI_API_KEY: settings.GEMINI_API_KEY || '', GEMINI_INSIGHTS_MODEL: settings.GEMINI_INSIGHTS_MODEL || '',
        ANKI_PYTHON: settings.ANKI_PYTHON || '',
        HOSTNAME: '127.0.0.1', PORT: new URL(windowsOrigin).port,
        LEETANKI_DESKTOP_BUILD: version, LEETANKI_RUNTIME_STATUS_FILE: health.file,
        LEETANKI_PACKAGED_WINDOWS: '1', LEETANKI_PG_BIN: db.bin, DB_NAME: windowsDbName, DB_USER: windowsDbUser,
        STUDY_PDF_DIR: path.join(data, 'media', 'study'), ATTEMPT_RECORDING_DIR: path.join(data, 'media', 'attempt-recordings'),
        BACKUP_DIR: path.join(data, 'backups'),
      };
      if (await run('windows-migrate.cjs', env, 'Database migrations').done !== 0) throw new Error('Database migrations failed.');
      const seedMarker = path.join(data, 'seeded-version');
      let seededVersion;
      try { seededVersion = await readFile(seedMarker, 'utf8'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (seededVersion !== version) {
        if (await run('seed.cjs', env, 'Study catalog').done !== 0) throw new Error('The initial study catalog could not be saved.');
        await writeFile(`${seedMarker}.tmp`, version);
        await rename(`${seedMarker}.tmp`, seedMarker);
      }
      const { done } = run('server.js', env, 'LeetAnki web server');
      void done.then(() => { serverExited = true; });
      const deadline = Date.now() + 90_000;
      while (!serverExited && Date.now() < deadline) {
        try {
          // A different process using the port cannot provide this launch's cookie-protected page.
          const response = await fetch(`${windowsOrigin}/api/desktop/health`, { signal: AbortSignal.timeout(1500), redirect: 'error' });
          if (response.ok && matchesHost(await response.json(), version)) {
            const ready = await fetch(`${windowsOrigin}/api/desktop/diagnostics`, {
              headers: { cookie: `leet_anki_pass=${passcode}` }, signal: AbortSignal.timeout(5000), redirect: 'error',
            });
            if (ready.ok && (await ready.json()).database?.status === 'ok') break;
          }
        } catch { /* The local server is still booting. */ }
        await sleep(350);
      }
      if (serverExited || Date.now() >= deadline) throw new Error(`The workspace server could not start on ${windowsOrigin}. Close any other service using port 3210.`);
      for (const [name, script] of [['ai', 'ai-insights-worker.cjs'], ['journal', 'daily-journal-worker.cjs']]) {
        const { child, done } = run(script, env, `${name} worker`);
        child.on('message', value => health.message(name, value));
        void done.then(() => health.exited(name));
      }
      return passcode;
    },
    async stop() {
      if (stopping) return;
      stopping = true;
      for (const child of children.keys()) child.kill();
      await Promise.all(children.values());
      health?.close();
      await db?.stop().catch(error => { log(`PostgreSQL shutdown: ${error.message}\n`); throw error; });
    },
  };
}

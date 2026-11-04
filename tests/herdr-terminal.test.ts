import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { TerminalManager } from '../desktop/terminals.mjs';
it.skipIf(!process.env.LEETANKI_HERDR_NATIVE)('attaches a real isolated Herdr session, detaches the PTY client, and explicitly stops the persistent session', async () => {
  const directory = await mkdtemp('/tmp/leetanki-herdr-');
  vi.stubEnv('XDG_CONFIG_HOME', directory); vi.stubEnv('XDG_DATA_HOME', `${directory}/data`); vi.stubEnv('XDG_STATE_HOME', `${directory}/state`); vi.stubEnv('HERDR_CONFIG_PATH', `${directory}/herdr/config.toml`);
  const manager = await new TerminalManager({ file: `${directory}/terminals.json`, defaultCwd: directory, emit: (event: { type: string; id?: string; token?: string; seq?: number }) => { if (event.type === 'data') manager.control({ action: 'ack', id: event.id, token: event.token, seq: event.seq }); } }).initialize();
  const id = `herdr:${randomUUID()}`, name = `leetanki-test-${randomUUID().slice(0, 8)}`;
  const until = async (condition: () => Promise<boolean>) => { const end = Date.now() + 15000; while (Date.now() < end) { if (await condition()) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error(`Herdr did not settle: ${JSON.stringify(manager.list())} ${manager.attach(id,'diagnostic')?.buffer.slice(-2000)}`); };
  try {
    await manager.start({ id, kind: 'herdr', cwd: directory, name: 'Test Herdr', herdrSession: name }); manager.attach(id, 'viewer');
    await until(async () => (await manager.herdrSessions()).some((session: { name: string; running: boolean }) => session.name === name && session.running));
    manager.control({ action: 'stop', id, token: 'viewer' });
    await until(async () => manager.list().sessions[0].status === 'stopped');
    expect((await manager.herdrSessions()).some((session: { name: string; running: boolean }) => session.name === name && session.running)).toBe(true);
    await manager.start({ id, kind: 'herdr', cwd: directory, name: 'Test Herdr', herdrSession: name }); manager.attach(id, 'viewer');
    await until(async () => manager.attach(id, 'viewer')?.buffer.length > 0);
    await manager.stopHerdr(id);
    await until(async () => !(await manager.herdrSessions()).some((session: { name: string; running: boolean }) => session.name === name && session.running));
  } finally { try { await manager.stopHerdr(id); } catch {} await manager.dispose(); vi.unstubAllEnvs(); await rm(directory, { recursive: true, force: true }); }
}, 45000);

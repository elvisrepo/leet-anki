import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, readFile, writeFile, rename, stat, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const exec = promisify(execFile);
const worker = fileURLToPath(new URL('./terminal-pty.py', import.meta.url));
const ID = /^(terminal|herdr):[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const LIMIT = 16, BUFFER = 512 * 1024;
export function terminalId(value) { return typeof value === 'string' && ID.test(value); }
export function herdrName(value) { return typeof value === 'string' && NAME.test(value); }
async function executable(name, extra = []) {
  const candidates = [...(process.env.PATH || '').split(path.delimiter).map(directory => path.join(directory, name)), ...extra];
  for (const candidate of candidates) try { await access(candidate, constants.X_OK); if ((await stat(candidate)).isFile()) return candidate; } catch {}
  return null;
}
export class TerminalManager {
  constructor({ file, emit, defaultCwd = homedir() }) { this.file = file; this.emit = emit; this.defaultCwd = defaultCwd; this.sessions = new Map(); this.serial = Promise.resolve(); this.disposed = false; }
  async initialize() {
    this.python = await executable('python3');
    this.herdr = await executable('herdr', [path.join(homedir(), '.local/bin/herdr'), path.join(homedir(), '.cargo/bin/herdr')]);
    try { if ((await stat(this.file)).size > 1024 * 1024) return this; const records = JSON.parse(await readFile(this.file, 'utf8')); if (Array.isArray(records)) for (const item of records.slice(0, 128)) if (terminalId(item.id) && typeof item.cwd === 'string' && typeof item.name === 'string' && (item.kind === 'terminal' || item.kind === 'herdr') && item.id.startsWith(`${item.kind}:`) && (item.kind !== 'herdr' || herdrName(item.herdrSession))) this.sessions.set(item.id, { id: item.id, kind: item.kind, cwd: item.cwd, name: item.name.slice(0, 80), herdrSession: item.kind === 'herdr' ? item.herdrSession : '', status: 'stopped', buffer: '', pending: '', seq: 0 }); } catch {}
    return this;
  }
  info(session) { return { id: session.id, kind: session.kind, name: session.name, cwd: session.cwd, herdrSession: session.herdrSession || '', status: session.status, exitCode: session.exitCode ?? null }; }
  list() { return { sessions: [...this.sessions.values()].map(value => this.info(value)), python: !!this.python, herdr: !!this.herdr, supported: process.platform !== 'win32', defaultCwd: this.defaultCwd }; }
  save() {
    const records = [...this.sessions.values()].map(value => this.info(value));
    this.serial = this.serial.catch(() => {}).then(async () => { await mkdir(path.dirname(this.file), { recursive: true }); const temporary = `${this.file}.tmp`; await writeFile(temporary, JSON.stringify(records), { mode: 0o600 }); await rename(temporary, this.file); });
    return this.serial;
  }
  async herdrSessions() {
    if (!this.herdr) throw new Error('Herdr is not installed. Install it, then restart LeetAnki.');
    const { stdout } = await exec(this.herdr, ['session', 'list', '--json'], { timeout: 5000, maxBuffer: 1024 * 1024 });
    const data = JSON.parse(stdout);
    return (Array.isArray(data.sessions) ? data.sessions : []).filter(item => herdrName(item.name)).map(item => ({ name: item.name, running: item.running === true }));
  }
  start(request) { this.starts = (this.starts || Promise.resolve()).catch(() => {}).then(() => this.startSession(request)); return this.starts; }
  async startSession(request) {
    if (this.disposed) throw new Error('The terminal manager is shutting down.');
    if (!terminalId(request.id) || !request.id.startsWith(`${request.kind}:`) || !['terminal', 'herdr'].includes(request.kind)) throw new Error('Invalid terminal session.');
    const previous = this.sessions.get(request.id); if (previous?.status === 'running') return this.info(previous);
    if (process.platform === 'win32' || !this.python) throw new Error('Terminal panes currently require Python 3 on Linux or macOS.');
    if ([...this.sessions.values()].filter(item => item.status === 'running' || item.starting).length >= LIMIT) throw new Error(`Stop a terminal before starting another (maximum ${LIMIT} running sessions).`);
    const cwd = typeof request.cwd === 'string' && request.cwd.trim() ? path.resolve(request.cwd.trim().replace(/^~(?=\/|$)/, homedir())) : this.defaultCwd;
    if (!(await stat(cwd)).isDirectory()) throw new Error('Choose an existing project folder.');
    let command, args;
    if (request.kind === 'herdr') {
      if (!this.herdr) throw new Error('Herdr is not installed. Install it, then restart LeetAnki.');
      if (!herdrName(request.herdrSession)) throw new Error('Use a Herdr session name with letters, numbers, hyphens or underscores (up to 64 characters).');
      command = this.herdr; args = [command, '--session', request.herdrSession];
    } else { command = process.env.SHELL && path.isAbsolute(process.env.SHELL) ? process.env.SHELL : '/bin/bash'; await access(command, constants.X_OK); args = [command, '-i']; }
    if (this.disposed) throw new Error('The terminal manager is shutting down.');
    const session = { id: request.id, kind: request.kind, cwd, name: typeof request.name === 'string' ? request.name.trim().slice(0, 80) || 'Terminal' : 'Terminal', herdrSession: request.kind === 'herdr' ? request.herdrSession : '', status: 'running', buffer: '', pending: '', seq: 0, token: previous?.token, starting: true };
    this.sessions.set(request.id, session);
    const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'LeetAnki', PWD: cwd };
    delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
    for (const key of Object.keys(env)) if (key.startsWith('HERDR_') && key !== 'HERDR_CONFIG_PATH') delete env[key];
    const child = spawn(this.python, ['-u', worker, JSON.stringify({ command, args, cwd, cols: 100, rows: 30 })], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    session.child = child; session.starting = false;
    let protocol = '', diagnostic = '';
    const end = code => { if (session.status !== 'running') return; session.status = 'stopped'; session.exitCode = code; this.flush(session); this.emit({ type: 'state', token: session.token, session: this.info(session) }); };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', data => {
      protocol += data; let index;
      while ((index = protocol.indexOf('\n')) >= 0) {
        const line = protocol.slice(0, index); protocol = protocol.slice(index + 1);
        try { const event = JSON.parse(line); if (event.type === 'data') this.output(session, event.data); else if (event.type === 'exit') end(event.code); } catch { end(-1); child.kill(); }
      }
      if (session.pending.length > 128 * 1024 && session.token) child.stdout.pause();
    });
    child.stderr.on('data', data => { diagnostic = (diagnostic + data.toString()).slice(-4000); });
    child.on('error', error => { this.output(session, `\r\nTerminal could not start: ${error.message}\r\n`); end(-1); });
    child.on('exit', code => { if (diagnostic && code) this.output(session, `\r\n${diagnostic}\r\n`); end(code); });
    // Expected errors and ended pipes stay in the terminal instead of crashing Electron.
    child.stdin.on('error', () => {});
    await this.save(); return this.info(session);
  }
  output(session, data) {
    session.buffer = (session.buffer + data).slice(-BUFFER);
    if (session.token) { session.pending += data; if (!session.timer) session.timer = setTimeout(() => { session.timer = null; this.flush(session); }, 16); }
  }
  flush(session) {
    if (!session.token || !session.pending || session.inflight) return;
    const data = session.pending; session.pending = ''; session.inflight = true;
    this.emit({ type: 'data', id: session.id, token: session.token, seq: ++session.seq, data });
  }
  attach(id, token) {
    const session = this.sessions.get(id); if (!session) return null;
    session.token = token; session.pending = ''; session.inflight = false; session.child?.stdout.resume();
    return { ...this.info(session), buffer: session.buffer, seq: session.seq };
  }
  control(request) {
    if (!terminalId(request.id) || typeof request.token !== 'string' || request.token.length > 100) throw new Error('Invalid terminal request.');
    const session = this.sessions.get(request.id);
    if (request.action === 'attach') return this.attach(request.id, request.token);
    if (!session || session.token !== request.token) return null;
    if (request.action === 'detach') { session.token = null; session.pending = ''; session.inflight = false; session.child?.stdout.resume(); }
    else if (request.action === 'ack') { if (request.seq === session.seq) { session.inflight = false; this.flush(session); if (session.pending.length < 128 * 1024) session.child?.stdout.resume(); } }
    else if (request.action === 'write') {
      if (typeof request.data !== 'string' || request.data.length > 65536 || session.status !== 'running') throw new Error('Terminal input is unavailable or too large.');
      if (session.child.stdin.writableLength > 1024 * 1024) throw new Error('Terminal input is busy. Try a smaller paste.');
      session.child.stdin.write(JSON.stringify({ type: 'input', data: Buffer.from(request.data).toString('base64') }) + '\n');
    } else if (request.action === 'resize') {
      if (!Number.isSafeInteger(request.cols) || !Number.isSafeInteger(request.rows) || request.cols < 2 || request.rows < 1 || request.cols > 1000 || request.rows > 500) throw new Error('Invalid terminal size.');
      if (session.status === 'running') session.child.stdin.write(JSON.stringify({ type: 'resize', cols: request.cols, rows: request.rows }) + '\n');
    } else if (request.action === 'stop') this.stop(session);
    else throw new Error('Invalid terminal action.');
    return this.info(session);
  }
  stop(session) { if (session?.child && session.status === 'running') session.child.kill('SIGTERM'); }
  async stopHerdr(id) {
    const session = this.sessions.get(id); if (!session || session.kind !== 'herdr' || !herdrName(session.herdrSession)) throw new Error('Select a valid Herdr session.');
    await exec(this.herdr, ['session', 'stop', session.herdrSession, '--json'], { timeout: 8000, maxBuffer: 1024 * 1024 }); this.stop(session); return this.info(session);
  }
  detachAll() { for (const session of this.sessions.values()) { session.token = null; session.pending = ''; session.inflight = false; session.child?.stdout.resume(); } }
  dispose() { this.disposed = true; for (const session of this.sessions.values()) { clearTimeout(session.timer); this.stop(session); } return this.save(); }
}

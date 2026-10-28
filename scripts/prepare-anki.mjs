import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
const root = process.cwd();
function run(cmd, args) { const result = spawnSync(cmd, args, { stdio: 'inherit', cwd: root }); if (result.status !== 0) process.exit(result.status || 1); }
const python = process.platform === 'win32' ? path.join(root, '.venv-anki', 'Scripts', 'python.exe') : path.join(root, '.venv-anki', 'bin', 'python');
if (!existsSync(python)) run(process.env.PYTHON || 'python3', ['-m', 'venv', '.venv-anki']);
run(python, ['-m', 'pip', 'install', '-r', 'scripts/anki-requirements.txt']);

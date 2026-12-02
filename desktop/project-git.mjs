import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { validProjectPath } from '../lib/project-file-path.mjs';

const exec = promisify(execFile);
const MAX_OUTPUT = 512 * 1024;
const MAX_CHANGES = 1000;
const conflicts = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);
const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

async function git(folder, args, config = []) {
  const overrides = { GIT_CONFIG_COUNT: String(config.length) };
  for (const [index, [key, value]] of config.entries()) {
    overrides[`GIT_CONFIG_KEY_${index}`] = key;
    overrides[`GIT_CONFIG_VALUE_${index}`] = value;
  }
  try {
    const { stdout } = await exec('git', ['--literal-pathspecs', '-c', 'core.fsmonitor=false', '-C', folder, ...args], {
      env: { ...environment, ...overrides, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', LC_ALL: 'C' },
      timeout: 8000, maxBuffer: MAX_OUTPUT, windowsHide: true,
    });
    return stdout;
  } catch (error) {
    if (error.code === 'ENOENT') throw Object.assign(new Error('Git is required to view project history and changes.'), { code: 'GIT_MISSING' });
    if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new Error('Git output exceeds the 512 KB preview limit.');
    if (error.killed) throw new Error('Git took too long. Refresh to try again.');
    if (error.stderr?.includes('not a git repository')) return null;
    throw new Error('Git could not read this repository.');
  }
}

async function readOnlyOptions(folder) {
  const config = await git(folder, ['config', '--null', '--list', '--name-only']);
  const drivers = new Set();
  for (const name of config?.split('\0') ?? []) {
    const match = /^filter\.(.+)\.(?:clean|process|required)$/.exec(name);
    if (match) drivers.add(match[1]);
  }
  return [...drivers].flatMap(driver => [[`filter.${driver}.clean`, ''], [`filter.${driver}.process`, ''], [`filter.${driver}.required`, 'false']]);
}

export async function projectGitChanges(folder) {
  const prefix = await git(folder, ['rev-parse', '--show-prefix']);
  if (prefix === null) return null;
  const relativePrefix = prefix.replace(/\r?\n$/, '');
  const status = await git(folder, ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--ignore-submodules=dirty', '--', '.'], await readOnlyOptions(folder));
  if (status === null) return null;
  const entries = [];
  let limited = false;
  for (const record of status.split('\0')) {
    const state = record.slice(0, 2), location = record.slice(3);
    if (!location.startsWith(relativePrefix)) continue;
    const relativePath = location.slice(relativePrefix.length);
    if (!validProjectPath(relativePath)) continue;

    if (state === '??') entries.push({ relativePath, status: '?', mode: 'untracked' });
    else if (conflicts.has(state)) entries.push({ relativePath, status: 'U', mode: 'conflict' });
    else {
      if (state[0] !== ' ') entries.push({ relativePath, status: state[0], mode: 'staged' });
      if (state[1] !== ' ') entries.push({ relativePath, status: state[1], mode: 'working' });
    }
    if (entries.length > MAX_CHANGES) { limited = true; break; }
  }
  return { entries: entries.slice(0, MAX_CHANGES), limited };
}

export async function projectGitDiff(folder, relativePath, mode) {
  if (!validProjectPath(relativePath)) throw new Error('Invalid project file.');
  if (!['working', 'staged', 'conflict'].includes(mode)) throw new Error('Invalid Git diff mode.');
  const patch = await git(folder, ['diff', '--relative', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--ignore-submodules=dirty',
    '--output-indicator-new=+', '--output-indicator-old=-', '--output-indicator-context= ',
    ...(mode === 'staged' ? ['--cached'] : mode === 'conflict' ? ['--ours'] : []), '--', relativePath], await readOnlyOptions(folder));
  if (patch === null) throw new Error('This folder is outside a Git repository.');
  return patch;
}

export async function projectGitUntracked(folder, relativePath) {
  if (!validProjectPath(relativePath)) throw new Error('Invalid project file.');
  const files = await git(folder, ['ls-files', '--others', '--exclude-standard', '-z', '--', relativePath]);
  if (files === null) throw new Error('This folder is outside a Git repository.');
  return files.split('\0').includes(relativePath);
}

export async function projectGitPaths(folder) {
  try {
    const listed = await git(folder, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--deduplicate', '--', '.']);
    return listed === null ? null : listed.split('\0').filter(validProjectPath);
  } catch (error) {
    if (error.code === 'GIT_MISSING' || /output exceeds/.test(error.message)) return null;
    throw error;
  }
}

export async function projectGitHistory(folder) {
  if (await git(folder, ['rev-parse', '--show-prefix']) === null) return null;
  const history = await git(folder, ['log', '--all', '--graph', '--date-order', '--no-color', '--no-show-signature',
    '--decorate=short', '--max-count=80', '--format=%x00%H%x1f%an%x1f%aI%x1f%D%x1f%s%x00']);
  return (history ?? '').trimEnd().split('\n').filter(Boolean).map(line => {
    const [graph, data] = line.split('\0');
    if (!data) return { graph };
    const [hash, author, date, refs, ...subject] = data.split('\x1f');
    return { graph, commit: { hash, author, date, refs, subject: subject.join(' ') } };
  });
}

export async function projectGitCommitFiles(folder, hash) {
  if (typeof hash !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash)) throw new Error('Invalid commit ID.');
  const patch = await git(folder, ['show', '--first-parent', '--format=', '--name-status', '-z', '--no-renames', '--relative', '--no-ext-diff', '--no-textconv', hash, '--', '.']);
  const fields = patch?.split('\0') ?? [];
  const entries = [];
  for (let i = 0; i + 1 < fields.length && entries.length < 200; i += 2) {
    if (validProjectPath(fields[i + 1])) entries.push({ status: fields[i].trim(), relativePath: fields[i + 1] });
  }
  return entries;
}

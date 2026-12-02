import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, opendir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validProjectPath } from '../lib/project-file-path.mjs';
import { projectGitChanges, projectGitCommitFiles, projectGitDiff, projectGitHistory, projectGitPaths, projectGitUntracked } from './project-git.mjs';

const MAX_FILE_BYTES = 512 * 1024;
const MAX_ENTRIES = 2000;
const MAX_STORE_BYTES = 2 * 1024 * 1024;
const SEARCH_FILES = 6000;
const SEARCH_RESULTS = 100;
const SEARCH_BYTES = 32 * 1024 * 1024;
const generatedDirectories = new Set(['.git', 'node_modules', '.next', '.venv', 'dist', 'coverage', '__pycache__']);
const studyId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function studyProjectScope(pathname) {
  const parts = pathname.split('/');
  return parts.length === 3 && parts[1] === 'study' && studyId.test(parts[2]) ? parts[2] : null;
}

export function projectFiles(file) {
  const folders = (async () => {
    try {
      if ((await stat(file)).size <= MAX_STORE_BYTES) {
        const records = JSON.parse(await readFile(file, 'utf8'));
        return new Map(records.filter(([scope, folder]) => studyId.test(scope) && studyId.test(folder.id) && path.isAbsolute(folder.path)));
      }
    } catch { /* A new or unreadable profile starts without a selected folder. */ }
    return new Map();
  })();
  let pending = Promise.resolve();

  async function resolveEntry(scope, folderId, relativePath) {
    const folder = (await folders).get(scope);
    if (!folder || folder.id !== folderId) throw new Error('This file belongs to a previously selected project folder.');
    if (relativePath !== '' && !validProjectPath(relativePath)) throw new Error('Invalid project path.');
    const entry = path.resolve(folder.path, relativePath);
    const relative = path.relative(folder.path, entry);
    if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) throw new Error('Invalid project path.');
    if (await realpath(entry) !== entry || await realpath(folder.path) !== folder.path) throw new Error('Symbolic links are outside the file viewer.');
    return entry;
  }

  return {
    async current(scope) { return (await folders).get(scope) ?? null; },
    select(scope, directory) {
      const update = pending.catch(() => {}).then(async () => {
        const selected = await realpath(directory);
        if (!(await stat(selected)).isDirectory()) throw new Error('Choose a project folder.');
        const records = await folders;
        const previous = records.get(scope);
        if (previous?.path === selected) return previous;
        const folder = { id: randomUUID(), path: selected };
        const next = new Map(records).set(scope, folder);
        const data = JSON.stringify([...next]);
        if (Buffer.byteLength(data) > MAX_STORE_BYTES) throw new Error('Project folder preferences are full.');
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, data, { mode: 0o600 });
        await rename(`${file}.tmp`, file);
        records.set(scope, folder);
        return folder;
      });
      pending = update;
      return update;
    },
    async list(scope, folderId, relativePath) {
      const entry = await resolveEntry(scope, folderId, relativePath);
      const directory = await opendir(entry);
      const entries = [];
      let limited = false;
      for await (const child of directory) {
        const kind = child.isDirectory() ? 'directory' : child.isFile() ? 'file' : null;
        if (!kind || !validProjectPath(child.name)) continue;
        if (entries.length >= MAX_ENTRIES) { limited = true; break; }
        entries.push({ name: child.name, kind });
      }
      entries.sort((left, right) => (left.kind === right.kind ? left.name.localeCompare(right.name, undefined, { numeric: true }) : left.kind === 'directory' ? -1 : 1));
      return { entries, limited };
    },
    async changes(scope, folderId) {
      return projectGitChanges(await resolveEntry(scope, folderId, ''));
    },
    async history(scope, folderId) {
      return projectGitHistory(await resolveEntry(scope, folderId, ''));
    },
    async commitFiles(scope, folderId, hash) {
      return projectGitCommitFiles(await resolveEntry(scope, folderId, ''), hash);
    },
    async paths(scope, folderId) {
      const root = await resolveEntry(scope, folderId, '');
      const candidates = await projectGitPaths(root);
      if (candidates) return { paths: candidates.slice(0, SEARCH_FILES), limited: candidates.length > SEARCH_FILES };
      const paths = [], directories = [''];
      let visited = 0;
      while (directories.length) {
        const relative = directories.pop();
        const entry = await resolveEntry(scope, folderId, relative).catch(() => null);
        const directory = entry && await opendir(entry).catch(() => null);
        if (!directory) continue;
        for await (const child of directory) {
          if (++visited > 24000 || paths.length === SEARCH_FILES) return { paths, limited: true };
          const name = relative ? `${relative}/${child.name}` : child.name;
          if (!validProjectPath(name)) continue;
          if (child.isDirectory() && !generatedDirectories.has(child.name)) directories.push(name);
          else if (child.isFile()) paths.push(name);
        }
      }
      return { paths, limited: false };
    },
    async search(scope, folderId, query) {
      if (typeof query !== 'string' || !query.trim() || query.length > 200 || /[\r\n\0]/.test(query)) throw new Error('Enter a single line of text to search.');
      const needle = query.toLowerCase();
      const { paths, limited } = await this.paths(scope, folderId);
      const results = [];
      const deadline = Date.now() + 4500;
      let bytes = 0;
      for (const relativePath of paths) {
        if (bytes >= SEARCH_BYTES || Date.now() > deadline) return { results, limited: true };
        const file = await this.read(scope, folderId, relativePath).catch(() => null);
        if (!file) continue;
        bytes += Buffer.byteLength(file.text);
        const lines = file.text.split(/\r?\n/);
        for (const [index, text] of lines.entries()) {
          const column = text.toLowerCase().indexOf(needle);
          if (column < 0) continue;
          if (results.length === SEARCH_RESULTS) return { results, limited: true };
          const start = Math.max(0, column - 60);
          results.push({ relativePath, line: index + 1, text: `${start ? '…' : ''}${text.slice(start, start + 230)}` });
        }
      }
      return { results, limited };
    },
    async diff(scope, folderId, relativePath, mode) {
      const folder = await resolveEntry(scope, folderId, '');
      if (mode !== 'untracked') return projectGitDiff(folder, relativePath, mode);
      if (!await projectGitUntracked(folder, relativePath)) return '';
      const { text } = await this.read(scope, folderId, relativePath);
      if (!text) return '';
      const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
      return `@@ -0,0 +1,${lines.length} @@\n${lines.map(line => `+${line}`).join('\n')}\n`;
    },
    async read(scope, folderId, relativePath) {
      if (!validProjectPath(relativePath)) throw new Error('Invalid project file.');
      const entry = await resolveEntry(scope, folderId, relativePath);
      if (!(await stat(entry)).isFile()) throw new Error('Choose a regular file.');
      const handle = await open(entry, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      try {
        if (process.platform === 'linux' && await realpath(`/proc/self/fd/${handle.fd}`) !== entry) throw new Error('The file moved. Refresh the file tree.');
        const info = await handle.stat();
        if (!info.isFile()) throw new Error('Choose a regular file.');
        if (info.size > MAX_FILE_BYTES) throw new Error('This file exceeds the 512 KB preview limit.');
        const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
        let size = 0;
        while (size < buffer.length) {
          const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
          if (bytesRead === 0) break;
          size += bytesRead;
        }
        if (size > MAX_FILE_BYTES) throw new Error('This file exceeds the 512 KB preview limit.');
        const bytes = buffer.subarray(0, size);
        if (bytes.includes(0)) throw new Error('This file is binary. The viewer opens UTF-8 text files.');
        try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }; }
        catch { throw new Error('This file is binary or uses a different encoding. The viewer opens UTF-8 text files.'); }
      } finally { await handle.close(); }
    },
  };
}

import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { projectFiles } from '../desktop/project-files.mjs';

it('shows staged, working, deleted, and untracked files scoped to the selected folder', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'leetanki-git-'));
  const scope = 'f32b2a05-1620-4f74-9a5a-e30b163db9f9';
  const git = (...args: string[]) => execFileSync('git', ['-C', directory, ...args], { stdio: 'pipe' });
  try {
    const files = projectFiles(join(directory, 'desktop', 'folders.json'));
    const project = join(directory, 'project');
    await mkdir(project);
    const folder = await files.select(scope, project);
    expect(await files.changes(scope, folder.id)).toBeNull();

    git('init', '-q');
    const tracked = join(project, '[draft].md');
    const deleted = join(project, 'old.txt');
    await writeFile(tracked, '# Original\n');
    await writeFile(deleted, 'This line is being deleted.\n');
    await writeFile(join(directory, 'outside.txt'), 'outside');
    git('add', 'project', 'outside.txt');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgSign=false', '-c', `core.hooksPath=${directory}/missing`, 'commit', '-qm', 'Initial files');
    const base = git('rev-parse', 'HEAD').toString().trim();
    git('branch', 'review-branch');
    await writeFile(tracked, '# Staged\n');
    git('add', '--', 'project/[draft].md');
    await writeFile(tracked, '# Working\n');
    await unlink(deleted);
    await writeFile(join(project, 'new file.ts'), 'const value = 1;\n');
    await writeFile(join(directory, 'outside.txt'), 'outside changes');

    const history = await files.history(scope, folder.id);
    expect(history?.[0]).toMatchObject({ graph: '* ', commit: { hash: base, subject: 'Initial files', author: 'Test' } });
    expect(history?.[0]?.commit?.refs).toContain('review-branch');
    expect(await files.commitFiles(scope, folder.id, base)).toEqual([{ status: 'A', relativePath: '[draft].md' }, { status: 'A', relativePath: 'old.txt' }]);
    expect((await files.paths(scope, folder.id)).paths).toContain('new file.ts');
    expect((await files.search(scope, folder.id, 'WORKING')).results).toEqual([{ relativePath: '[draft].md', line: 1, text: '# Working' }]);

    expect((await files.changes(scope, folder.id))?.entries).toEqual([
      { relativePath: '[draft].md', status: 'M', mode: 'staged' },
      { relativePath: '[draft].md', status: 'M', mode: 'working' },
      { relativePath: 'old.txt', status: 'D', mode: 'working' },
      { relativePath: 'new file.ts', status: '?', mode: 'untracked' },
    ]);
    expect(await files.diff(scope, folder.id, '[draft].md', 'staged')).toContain('-# Original\n+# Staged');
    expect(await files.diff(scope, folder.id, '[draft].md', 'working')).toContain('-# Staged\n+# Working');
    expect(await files.diff(scope, folder.id, 'old.txt', 'working')).toContain('-This line is being deleted.');
    expect(await files.diff(scope, folder.id, 'new file.ts', 'untracked')).toContain('+const value = 1;');
    await expect(files.diff(scope, folder.id, '../outside.txt', 'working')).rejects.toThrow('Invalid project file');
    git('add', 'project/new file.ts');
    expect(await files.diff(scope, folder.id, 'new file.ts', 'untracked')).toBe('');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

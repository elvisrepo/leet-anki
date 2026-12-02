import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { projectFiles, studyProjectScope } from '../desktop/project-files.mjs';

it('remembers per-topic folders and bounds listings and file reads to a selected project', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'leetanki-files-'));
  const scope = 'f32b2a05-1620-4f74-9a5a-e30b163db9f9';
  const otherScope = '13902a2a-f7da-4b80-9450-296ddd73c407';
  try {
    const project = join(temporary, 'project');
    const preferences = join(temporary, 'project-folders.json');
    await mkdir(join(project, 'src'), { recursive: true });
    await writeFile(join(project, 'src', 'main.ts'), 'export const ready = true;');
    await writeFile(join(project, 'notes.md'), '# Project');
    await writeFile(join(project, 'image.bin'), Buffer.from([0, 255]));
    await writeFile(join(project, 'large.txt'), Buffer.alloc(512 * 1024 + 1, 'a'));
    await writeFile(join(temporary, 'outside.txt'), 'outside project');
    if (process.platform !== 'win32') await symlink(temporary, join(project, 'outside'));

    expect(studyProjectScope(`/study/${scope}`)).toBe(scope);
    expect(studyProjectScope('/study/trash')).toBeNull();
    const initial = projectFiles(preferences);
    expect(await initial.current(scope)).toBeNull();
    const folder = await initial.select(scope, project);

    const restored = projectFiles(preferences);
    expect(await restored.current(scope)).toEqual(folder);
    expect(await restored.current(otherScope)).toBeNull();
    expect((await restored.list(scope, folder.id, '')).entries.map(entry => entry.name)).toEqual(['src', 'image.bin', 'large.txt', 'notes.md']);
    expect(await restored.read(scope, folder.id, 'src/main.ts')).toEqual({ text: 'export const ready = true;' });
    expect((await restored.paths(scope, folder.id)).paths).toContain('src/main.ts');
    expect((await restored.search(scope, folder.id, 'const ready')).results).toEqual([{ relativePath: 'src/main.ts', line: 1, text: 'export const ready = true;' }]);
    await expect(restored.read(otherScope, folder.id, 'notes.md')).rejects.toThrow();
    await expect(restored.read(scope, folder.id, '../outside.txt')).rejects.toThrow('Invalid');
    if (process.platform !== 'win32') await expect(restored.read(scope, folder.id, 'outside/outside.txt')).rejects.toThrow('Symbolic links');
    await expect(restored.read(scope, folder.id, 'image.bin')).rejects.toThrow('binary');
    await expect(restored.read(scope, folder.id, 'large.txt')).rejects.toThrow('512 KB');
    await restored.select(scope, join(project, 'src'));
    await expect(restored.read(scope, folder.id, 'notes.md')).rejects.toThrow('previously selected project folder');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

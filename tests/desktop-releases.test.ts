import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { releaseStore, runningBuilds, runtimeKey } from '../desktop/releases.mjs';
import { desktopUpdates } from '../desktop/updates.mjs';
const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))); });
async function fixture() { const directory = await mkdtemp(path.join(tmpdir(), 'leetanki-release-')); directories.push(directory); return directory; }
async function complete(directory: string, build: string) { await mkdir(path.join(directory, build), { recursive: true }); await writeFile(path.join(directory, build, 'BUILD_ID'), build); }

describe('desktop production releases', () => {
  it('preserves the selected release on failure and swaps current/previous atomically for rollback', async () => {
    const directory = await fixture(), store = releaseStore(directory);
    const a = { build: 'release-100-aaaaaaaa', runtimeKey: 'compatible', appVersion: '0.1.0' };
    const b = { build: 'release-200-bbbbbbbb', runtimeKey: 'compatible', appVersion: '0.2.0' };
    await complete(directory, a.build); await complete(directory, b.build);
    await store.promote(a);
    expect((await store.read()).previous).toBeNull();
    await expect(store.promote({ build: 'release-300-cccccccc' })).rejects.toThrow('incomplete');
    expect((await store.read()).current?.build).toBe(a.build);
    await store.promote(b);
    expect(await store.read()).toMatchObject({ current: b, previous: a });
    await store.promote(b); expect((await store.read()).previous?.build).toBe(a.build);
    await expect(store.rollback('different-runtime')).rejects.toThrow('Dependencies');
    expect((await store.read()).current?.build).toBe(b.build);
    await store.rollback('compatible');
    expect(await store.read()).toMatchObject({ current: a, previous: b });
    const selection = JSON.parse(await readFile(path.join(directory, 'current.json'), 'utf8'));
    expect(selection.build).toBe(a.build); expect(selection.previous.build).toBe(b.build);
  });
  it('reads legacy selections, rejects escaped/missing builds, and handles corrupt manifests', async () => {
    const directory = await fixture(), store = releaseStore(directory);
    const a = 'release-100-aaaaaaaa', b = 'release-200-bbbbbbbb';
    await complete(directory, a); await complete(directory, b);
    await writeFile(path.join(directory, 'current.json'), JSON.stringify({ build: a, createdAt: 'legacy' }));
    await store.promote({ build: b });
    expect((await store.read()).previous?.build).toBe(a);
    await store.rollback('new-runtime'); expect((await store.read()).current?.build).toBe(a);
    await expect(store.promote({ build: '../../outside' })).rejects.toThrow('incomplete');
    await rm(path.join(directory, b), { recursive: true });
    await expect(store.rollback('new-runtime')).rejects.toThrow('No complete previous');
    await writeFile(path.join(directory, 'current.json'), '{');
    expect(await store.read()).toEqual({ current: null, previous: null });
  });
  it('removes only builds that are not selected, kept for rollback or running', async () => {
    const directory = await fixture(), store = releaseStore(directory);
    const builds = ['a', 'b', 'c', 'd', 'e'].map((letter, index) => `release-${index + 1}00-${letter.repeat(8)}`);
    for (const build of builds) await complete(directory, build);
    await mkdir(path.join(directory, 'release-600-ffffffff')); // an interrupted build
    await mkdir(path.join(directory, 'my-files')); await writeFile(path.join(directory, 'tsconfig.json'), '{}');
    const outside = await fixture(); await writeFile(path.join(outside, 'keep'), ''); await symlink(outside, path.join(directory, 'release-700-abababab'));
    expect(await store.prune()).toEqual([]); // nothing selected yet
    await store.promote({ build: builds[3] }); await store.promote({ build: builds[4] });
    expect((await store.prune([builds[1]])).sort()).toEqual([builds[0], builds[2], 'release-600-ffffffff']);
    expect((await readdir(directory)).sort()).toEqual(['current.json', 'my-files', builds[1], builds[3], builds[4], 'release-700-abababab', 'tsconfig.json'].sort());
    expect(await readdir(outside)).toEqual(['keep']);
    expect(await store.read()).toMatchObject({ current: { build: builds[4] }, previous: { build: builds[3] } });
  });
  it('identifies the build being served and refuses to guess', async () => {
    let body = JSON.stringify({ build: 'release-100-aaaaaaaa' });
    const server = createServer((_request, response) => response.setHeader('connection', 'close').end(body));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      expect(await runningBuilds(url, 'release-200-bbbbbbbb')).toEqual(['release-200-bbbbbbbb', 'release-100-aaaaaaaa']);
      body = 'not json'; expect(await runningBuilds(url, undefined)).toBeNull();
      body = '{"build":null}'; expect(await runningBuilds(url, undefined)).toBeNull();
    } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    expect(await runningBuilds(url, undefined)).toEqual([]);
    expect(await runningBuilds(url, 'release-200-bbbbbbbb')).toEqual(['release-200-bbbbbbbb']);
  });
  it('compares dependency/runtime compatibility without rejecting ordinary script/version changes', async () => {
    const root = await fixture();
    const pkg = { version: '0.1.0', scripts: { build: 'next build' }, dependencies: { next: '16.4.2' } };
    await writeFile(path.join(root, 'package.json'), JSON.stringify(pkg)); await writeFile(path.join(root, 'pnpm-lock.yaml'), 'lock');
    const first = await runtimeKey(root);
    await writeFile(path.join(root, 'package.json'), JSON.stringify({ ...pkg, version: '0.2.0', scripts: { build: 'next build --webpack' } }));
    expect(await runtimeKey(root)).toBe(first);
    await writeFile(path.join(root, 'pnpm-lock.yaml'), 'changed lock'); expect(await runtimeKey(root)).not.toBe(first);
  });
});

describe('native desktop update controller', () => {
  it('allows only fixed actions, reports failure, and prevents overlapping builds', async () => {
    const root = await fixture(); await mkdir(path.join(root, 'scripts'));
    await writeFile(path.join(root, 'scripts/build-desktop.mjs'), "console.log('x'.repeat(40000)); console.log('fixture build output'); setTimeout(() => process.exit(1), 100);");
    let finished!: () => void;
    const done = new Promise<void>((resolve) => { finished = resolve; });
    const updater = desktopUpdates({ root, node: process.execPath, onChange: (state: { busy: boolean }) => { if (!state.busy) finished(); } });
    expect(() => updater.run('shell-command')).toThrow('Unknown');
    updater.run('build'); expect(updater.state().busy).toBe(true);
    expect(() => updater.run('rollback')).toThrow('already running');
    await done;
    expect(updater.state()).toMatchObject({ busy: false, status: 'failed' });
    expect(updater.state().output).toContain('fixture build output');
    expect(updater.state().output.length).toBeLessThanOrEqual(30_000);
  });
  it('cancels the supervised child and lets a later build proceed', async () => {
    const root = await fixture(); await mkdir(path.join(root, 'scripts'));
    await writeFile(path.join(root, 'scripts/build-desktop.mjs'), 'setTimeout(() => {}, 30000);');
    const updater = desktopUpdates({ root, node: process.execPath, onChange: () => {} });
    updater.run('build'); await updater.cancel();
    expect(updater.state()).toMatchObject({ busy: false, status: 'cancelled' });
    await writeFile(path.join(root, 'scripts/build-desktop.mjs'), 'process.exit(0);');
    updater.run('build'); await updater.cancel();
    expect(updater.state().busy).toBe(false);
  });
});

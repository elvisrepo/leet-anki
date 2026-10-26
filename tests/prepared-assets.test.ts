import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { prepareAssets } from '../scripts/prepared-assets.mjs';

describe('prepared editor and PDF assets', () => {
  it('skips unchanged builds and regenerates changed inputs or missing outputs', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'leet-assets-test-'));
    const input = join(directory, 'input'), dependency = join(directory, 'dependency'), output = join(directory, 'output');
    let builds = 0;
    try {
      await writeFile(input, 'source'); await writeFile(dependency, 'first dependency');
      const options = { name: 'fixture', inputs: [input], outputs: [output], cacheDirectory: join(directory, 'cache'), prepare: async () => { builds++; await writeFile(output, 'built '+builds); return { inputs: [dependency] }; } };
      expect(await prepareAssets(options)).toBe(true);
      expect(await prepareAssets(options)).toBe(false); expect(builds).toBe(1);
      await writeFile(dependency, 'changed transitive dependency');
      expect(await prepareAssets(options)).toBe(true); expect(builds).toBe(2);
      await rm(output);
      expect(await prepareAssets(options)).toBe(true); expect(await readFile(output, 'utf8')).toBe('built 3');
      await writeFile(input, 'changed source configuration');
      expect(await prepareAssets(options)).toBe(true); expect(builds).toBe(4);
      await writeFile(join(directory, 'cache/fixture.json'), 'invalid manifest');
      expect(await prepareAssets(options)).toBe(true);
      expect(await prepareAssets(options)).toBe(false);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
});

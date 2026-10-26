import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const helper = fileURLToPath(import.meta.url);
async function fingerprints(paths) {
  return Promise.all([...new Set(paths.map((path) => resolve(path)))].sort().map(async (path) => {
    const entry = await stat(path);
    return { path, size: entry.size, mtimeMs: entry.mtimeMs };
  }));
}
export async function assetFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => entry.isDirectory() ? assetFiles(join(directory, entry.name)) : [join(directory, entry.name)]))).flat().sort();
}

/** Persist esbuild's dependency inventory as well as copied asset fingerprints. */
export async function prepareAssets({ name, inputs, outputs, prepare, cacheDirectory = join(root, 'node_modules/.cache/leet-anki-assets') }) {
  const marker = join(cacheDirectory, `${name}.json`);
  const base = await fingerprints([...inputs, helper]);
  try {
    const cached = JSON.parse(await readFile(marker, 'utf8'));
    if (JSON.stringify(cached.base) === JSON.stringify(base)
      && JSON.stringify(cached.inputs) === JSON.stringify(await fingerprints(cached.inputs.map((entry) => entry.path)))
      && JSON.stringify(cached.outputs) === JSON.stringify(await fingerprints(cached.outputs.map((entry) => entry.path)))
      && outputs.every((path) => cached.outputs.some((entry) => entry.path === resolve(path)))) return false;
  } catch { /* First install, changed dependency, or missing output: prepare again. */ }
  const generated = await prepare();
  const next = { base, inputs: await fingerprints(generated?.inputs ?? []), outputs: await fingerprints([...outputs, ...(generated?.outputs ?? [])]) };
  await mkdir(dirname(marker), { recursive: true });
  const temporary = `${marker}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(next));
  await rename(temporary, marker);
  return true;
}

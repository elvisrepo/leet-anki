import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { assetFiles, prepareAssets } from './prepared-assets.mjs';
const require = createRequire(import.meta.url);
const viewer = require.resolve('@embedpdf/react-pdf-viewer');
const snippet = createRequire(viewer).resolve('@embedpdf/snippet');
const destination = fileURLToPath(new URL('../public/pdf-reader/', import.meta.url));
const source = dirname(snippet);
const files = await assetFiles(source);
const changed = await prepareAssets({
  name: 'pdf-reader', inputs: [fileURLToPath(import.meta.url), ...files],
  outputs: files.map((file) => resolve(destination, file.slice(source.length + 1))),
  prepare: async () => {
    await mkdir(destination, { recursive: true });
    // Keep the viewer's worker, WASM and module chunks together so all assets are self-hosted.
    await cp(source, destination, { recursive: true });
  },
});
console.log(`${changed ? 'Prepared' : 'Reusing'} local PDF reader assets.`);

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { cp, mkdir } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const viewer = require.resolve('@embedpdf/react-pdf-viewer');
const snippet = createRequire(viewer).resolve('@embedpdf/snippet');
const destination = resolve('public/pdf-reader');
await mkdir(destination, { recursive: true });
// Keep the viewer's worker, WASM and module chunks together so all assets are self-hosted.
await cp(dirname(snippet), destination, { recursive: true });

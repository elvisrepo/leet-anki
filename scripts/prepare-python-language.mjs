import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('monaco-pyright-lsp/package.json'));
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const destination = new URL(`../public/python-language/${version}/`, import.meta.url);
await mkdir(destination, { recursive: true });
await copyFile(join(root, 'dist/worker.js'), new URL('worker.js', destination));
await copyFile(join(root, 'LICENSE'), new URL('LICENSE', destination));
const monacoRoot = dirname(require.resolve('monaco-editor/package.json'));
const monacoDestination = new URL('../public/monaco/', import.meta.url);
await mkdir(monacoDestination, { recursive: true });
await build({
  entryPoints: [join(monacoRoot, 'esm/vs/editor/editor.worker.js')],
  outfile: new URL('editor.worker.js', monacoDestination).pathname,
  bundle: true, format: 'iife', platform: 'browser', minify: true,
});
await copyFile(join(monacoRoot, 'LICENSE'), new URL('LICENSE', monacoDestination));
console.log(`Prepared local Monaco and Python workers (${version}).`);

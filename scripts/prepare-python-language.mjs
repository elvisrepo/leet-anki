import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { prepareAssets } from './prepared-assets.mjs';

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('monaco-pyright-lsp/package.json'));
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const destination = new URL(`../public/python-language/${version}/`, import.meta.url);
const monacoRoot = dirname(require.resolve('monaco-editor/package.json'));
const monacoDestination = new URL('../public/monaco/', import.meta.url);
const editorEntry = fileURLToPath(new URL('../lib/monaco-editor.ts', import.meta.url));
const changed = await prepareAssets({
  name: 'python-monaco',
  inputs: [fileURLToPath(import.meta.url), editorEntry, join(root, 'package.json'), join(root, 'dist/worker.js'), join(root, 'LICENSE'), join(monacoRoot, 'package.json'), join(monacoRoot, 'LICENSE'), require.resolve('esbuild/package.json')],
  outputs: [new URL('worker.js', destination), new URL('LICENSE', destination), new URL('editor.worker.js', monacoDestination), new URL('editor.js', monacoDestination), new URL('editor.css', monacoDestination), new URL('LICENSE', monacoDestination)].map((url) => fileURLToPath(url)),
  prepare: async () => {
    await mkdir(destination, { recursive: true });
    await copyFile(join(root, 'dist/worker.js'), new URL('worker.js', destination));
    await copyFile(join(root, 'LICENSE'), new URL('LICENSE', destination));
    await mkdir(monacoDestination, { recursive: true });
    const result = await build({
      entryPoints: [join(monacoRoot, 'esm/vs/editor/editor.worker.js')],
      outfile: fileURLToPath(new URL('editor.worker.js', monacoDestination)),
      bundle: true, format: 'iife', platform: 'browser', minify: true, metafile: true,
    });
    const editor = await build({
      entryPoints: [editorEntry], outfile: fileURLToPath(new URL('editor.js', monacoDestination)),
      bundle: true, format: 'esm', platform: 'browser', minify: true, metafile: true,
      loader: { '.ttf': 'file' }, assetNames: 'assets/[name]-[hash]', publicPath: '/monaco',
    });
    await copyFile(join(monacoRoot, 'LICENSE'), new URL('LICENSE', monacoDestination));
    return { inputs: [...Object.keys(result.metafile.inputs), ...Object.keys(editor.metafile.inputs)], outputs: Object.keys(editor.metafile.outputs) };
  },
});
console.log(`${changed ? 'Prepared' : 'Reusing'} local Monaco and Python workers (${version}).`);

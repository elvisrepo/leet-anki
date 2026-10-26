import { cp, copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { assetFiles, prepareAssets } from './prepared-assets.mjs';

const require = createRequire(import.meta.url);
const source = dirname(require.resolve('@excalidraw/excalidraw'));
const destination = fileURLToPath(new URL('../public/excalidraw/', import.meta.url));
const entry = fileURLToPath(new URL('../lib/excalidraw-runtime.tsx', import.meta.url));
const assets = (await Promise.all(['fonts', 'data'].map((name) => assetFiles(join(source, name))))).flat();
const css = join(source, 'index.css');
const packageInfo = join(source, '../../package.json');
const changed = await prepareAssets({
  name: 'excalidraw',
  inputs: [fileURLToPath(import.meta.url), entry, css, packageInfo, ...assets, require.resolve('esbuild/package.json'), require.resolve('react/package.json'), require.resolve('react-dom/package.json')],
  outputs: [join(destination, 'canvas.js'), join(destination, 'index.css'), join(destination, 'package.json'), ...assets.map((file) => join(destination, file.slice(source.length + 1)))],
  prepare: async () => {
    await mkdir(destination, { recursive: true });
    const result = await build({
      entryPoints: [entry], outdir: destination, entryNames: 'canvas',
      bundle: true, splitting: true, format: 'esm', platform: 'browser',
      minify: true, metafile: true, legalComments: 'eof', define: { 'process.env.NODE_ENV': '"production"' },
      conditions: ['production'],
      loader: { '.woff2': 'file', '.ttf': 'file' }, assetNames: 'assets/[name]-[hash]',
    });
    await copyFile(css, join(destination, 'index.css'));
    await copyFile(packageInfo, join(destination, 'package.json'));
    for (const name of ['fonts', 'data']) await cp(join(source, name), join(destination, name), { recursive: true });
    return { inputs: Object.keys(result.metafile.inputs), outputs: Object.keys(result.metafile.outputs) };
  },
});
console.log(`${changed ? 'Prepared' : 'Reusing'} local Excalidraw assets.`);

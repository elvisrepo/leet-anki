import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { assetFiles, prepareAssets } from './prepared-assets.mjs';
const require = createRequire(import.meta.url);
const viewer = require.resolve('@embedpdf/react-pdf-viewer');
const snippet = createRequire(viewer).resolve('@embedpdf/snippet');
const destination = fileURLToPath(new URL('../public/pdf-reader/', import.meta.url));
const source = dirname(snippet);
const files = await assetFiles(source);

// EmbedPDF 2.15.1 shares a span between its editable DOM and Preact's rendered
// text. A browser-inserted line break can survive the render alongside the new
// saved text, so reopening the editor can pick up an extra copy of that line.
function fixTextAnnotationEditors(bundle) {
  // Free Text and Callout use separate components with the same edit lifecycle.
  for (const annotation of ['o.object', 'h']) {
    const contents = `${annotation}.contents`;
    const editEffect = `Me(()=>{var e;if(n&&l.current){c.current=!0;const t=l.current;t.focus();const n=null==u?void 0:u.findToolForAnnotation(${annotation})`;
    const render = `contentEditable:n,...Lm,children:${contents}})`;
    if (bundle.split(editEffect).length !== 2 || bundle.split(render).length !== 2) {
      throw new Error('Review the text annotation editor fix for this EmbedPDF bundle.');
    }
    // Leave the span mounted so it can save on blur. Preact owns its attributes,
    // and the browser owns its children during editing.
    const syncDisplay = `Pe(()=>{if(l.current&&!c.current)l.current.textContent=${contents}??""},[n,${contents}]);`;
    const startEdit = editEffect.replace('Me(', 'Pe(');
    bundle = bundle.replace(editEffect, syncDisplay + startEdit)
      .replace(render, 'contentEditable:n,...Lm})');
  }
  const textStyle = 'lineHeight:"1.18",overflow:"hidden",cursor:n?"text":';
  if (bundle.split(textStyle).length !== 3) throw new Error('Could not find the EmbedPDF text annotation styles.');
  return bundle.replaceAll(textStyle, 'whiteSpace:"pre-wrap",' + textStyle);
}

const changed = await prepareAssets({
  name: 'pdf-reader', inputs: [fileURLToPath(import.meta.url), ...files],
  outputs: files.map((file) => resolve(destination, file.slice(source.length + 1))),
  prepare: async () => {
    const bundlePath = files.find((file) => /^embedpdf-[^/]+\.js$/.test(file.slice(source.length + 1)));
    if (!bundlePath) throw new Error('Could not find the EmbedPDF viewer bundle.');
    const bundle = fixTextAnnotationEditors(await readFile(bundlePath, 'utf8'));
    await mkdir(destination, { recursive: true });
    // Keep the viewer's worker, WASM and module chunks together so all assets are self-hosted.
    await cp(source, destination, { recursive: true });
    await writeFile(resolve(destination, bundlePath.slice(source.length + 1)), bundle);
  },
});
console.log(`${changed ? 'Prepared' : 'Reusing'} local PDF reader assets.`);

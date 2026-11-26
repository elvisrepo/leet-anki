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

// EmbedPDF 2.15.1 edits a flex span and reads innerText on blur. Use a native
// multiline input so browser-generated markup and layout cannot change its value.
const textEditor = `
function useLeetAnkiPdfTextEditor(editing, annotation, scope, page) {
  const input = De(null), session = De(null);
  Pe(() => {
    if (!editing || !scope || !input.current) return;
    const field = input.current;
    let saved = annotation.contents ?? "";
    let value = saved, timer;
    field.value = value;
    const save = () => {
      clearTimeout(timer);
      if (value === saved || !scope.getAnnotationById(annotation.id)) return;
      saved = value;
      scope.updateAnnotation(page, annotation.id, { contents: value });
    };
    session.current = {
      save,
      change(next) {
        value = next;
        clearTimeout(timer);
        timer = setTimeout(save, 350);
      },
    };
    field.addEventListener("leetanki-pdf-text-flush", save);
    field.focus({ preventScroll: true });
    const placeholder = scope.findToolForAnnotation(annotation)?.defaults?.contents;
    field.setSelectionRange(placeholder === value ? 0 : value.length, value.length);
    return () => {
      field.removeEventListener("leetanki-pdf-text-flush", save);
      session.current = null;
      save();
    };
  }, [editing, annotation.id, page]);
  return {
    ref: input,
    "aria-label": "PDF annotation text",
    "data-leetanki-pdf-text-editor": "",
    onInput: event => session.current?.change(event.currentTarget.value),
    onBlur: event => {
      session.current?.change(event.currentTarget.value);
      session.current?.save();
    },
  };
}
const leetAnkiPdfTextInputStyle = {
  boxSizing: "border-box", width: "100%", height: "100%", minHeight: 0,
  margin: 0, padding: 0, border: 0, outline: "none", resize: "none",
  background: "transparent", color: "inherit", font: "inherit",
  lineHeight: "inherit", textAlign: "inherit",
};
`;

function fixTextAnnotationEditors(bundle) {
  function replace(needle, replacement, count = 1) {
    if (bundle.split(needle).length !== count + 1) throw new Error('Review the text annotation editor fix for this EmbedPDF bundle.');
    bundle = bundle.replaceAll(needle, replacement);
  }
  replace('function ip({documentId:e,isSelected:t,isEditing:n,annotation:o,', textEditor + 'function ip({documentId:e,isSelected:t,isEditing:n,annotation:o,');
  replace('const l=De(null),c=De(!1),{provides:d}=jm()', 'const {provides:d}=jm()', 2);
  // Free Text and Callout use separate components with the same edit lifecycle.
  for (const annotation of ['o.object', 'h']) {
    const contents = `${annotation}.contents`;
    const effectStart = 'Me(()=>{var e;if(n&&l.current)';
    const effect = bundle.match(/Me\(\(\)=>\{var e;if\(n&&l\.current\)[^;]*;[^;]*;.*?\},\[n\]\);/g)
      ?.find(candidate => candidate.startsWith(effectStart) && candidate.includes(`findToolForAnnotation(${annotation})`));
    const render = `contentEditable:n,...Lm,children:${contents}})`;
    if (!effect) throw new Error('Could not find the EmbedPDF text editing effect.');
    replace(effect, `const editor=useLeetAnkiPdfTextEditor(n,${annotation},u,i);`);
    replace(`Be("span",{ref:l,onBlur:()=>{c.current&&(c.current=!1,u&&l.current&&u.updateAnnotation(i,${annotation}.id,{contents:l.current.innerText.replace(/\\u00A0/g," ")}))},tabIndex:0,`, 'Be("span",{tabIndex:n?void 0:0,');
    replace(render, `children:n?Be("textarea",{...editor,style:leetAnkiPdfTextInputStyle}):${contents}})`);
  }
  replace('lineHeight:"1.18",overflow:"hidden",cursor:n?"text":', 'whiteSpace:"pre-wrap",lineHeight:"1.18",overflow:"hidden",cursor:n?"text":', 2);
  return bundle;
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

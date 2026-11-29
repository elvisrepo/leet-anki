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

const annotationPanel = `
const leetAnkiAnnotationWidthKey = "leetanki:view:pdf-annotation-width";
const leetAnkiAnnotationDefaultWidth = 160;
const leetAnkiAnnotationMinWidth = 144;
const leetAnkiAnnotationMaxWidth = 360;

function readLeetAnkiAnnotationWidth() {
  try {
    const width = Number(localStorage.getItem(leetAnkiAnnotationWidthKey));
    if (Number.isInteger(width) && width >= leetAnkiAnnotationMinWidth && width <= leetAnkiAnnotationMaxWidth) return width;
  } catch {}
  return leetAnkiAnnotationDefaultWidth;
}

function saveLeetAnkiAnnotationWidth(width) {
  try { localStorage.setItem(leetAnkiAnnotationWidthKey, String(width)); } catch {}
}

function LeetAnkiAnnotationPanel({ style, children, ...props }) {
  const [width, setWidth] = Se(readLeetAnkiAnnotationWidth);
  const drag = De(null);
  const clampWidth = next => Math.min(leetAnkiAnnotationMaxWidth, Math.max(leetAnkiAnnotationMinWidth, next));
  const saveWidth = next => {
    setWidth(next);
    saveLeetAnkiAnnotationWidth(next);
  };
  const finishDrag = event => {
    if (drag.current?.pointerId !== event.pointerId) return;
    saveLeetAnkiAnnotationWidth(drag.current.width);
    drag.current = null;
  };
  return j("div", {
    ...props,
    style: {
      ...style, position: "relative", width,
      "--leetanki-pdf-color-columns": "repeat(auto-fill, minmax(24px, 1fr))",
    },
  }, children, j("div", {
    role: "separator",
    tabIndex: 0,
    title: "Drag to resize. Double-click to reset.",
    "aria-label": "Resize annotation styles panel",
    "aria-orientation": "vertical",
    "aria-valuemin": leetAnkiAnnotationMinWidth,
    "aria-valuemax": leetAnkiAnnotationMaxWidth,
    "aria-valuenow": width,
    "aria-valuetext": width + " pixels",
    style: {
      position: "absolute", insetBlock: 0, right: 0, width: "12px",
      outlineOffset: "-2px",
      cursor: "col-resize", touchAction: "none", display: "grid", placeItems: "center",
    },
    onPointerDown: event => {
      if (event.button !== 0 || drag.current) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: width, width };
    },
    onPointerMove: event => {
      const current = drag.current;
      if (current?.pointerId !== event.pointerId) return;
      current.width = clampWidth(current.startWidth + Math.round(event.clientX - current.startX));
      setWidth(current.width);
    },
    onLostPointerCapture: finishDrag,
    onDoubleClick: () => saveWidth(leetAnkiAnnotationDefaultWidth),
    onKeyDown: event => {
      const widths = {
        ArrowLeft: clampWidth(width - 10), ArrowRight: clampWidth(width + 10),
        Home: leetAnkiAnnotationMinWidth, End: leetAnkiAnnotationMaxWidth,
      };
      if (!Object.hasOwn(widths, event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      saveWidth(widths[event.key]);
    },
  }, j("span", {
    "aria-hidden": "true",
    style: { width: "2px", height: "28px", borderRadius: "2px", background: "var(--color-fg-muted)" },
  })));
}
`;

function customizePdfViewer(bundle) {
  function replace(needle, replacement, count = 1) {
    if (bundle.split(needle).length !== count + 1) throw new Error(`Could not apply the EmbedPDF viewer customization for: ${needle}`);
    bundle = bundle.replaceAll(needle, replacement);
  }

  // The desktop sidebar and compact bottom sheet share the annotation controls.
  replace('function vx(e){var t=e.schema', annotationPanel + 'function vx(e){var t=e.schema');
  const sidebarClasses = '{className:"".concat(f," border-border-default bg-bg-surface flex flex-col shadow-lg")';
  replace(`return j("div",${sidebarClasses}`, `return j("annotation-panel"===t.id?LeetAnkiAnnotationPanel:"div",${sidebarClasses}`);
  // Keep each color swatch and its focus ring within the narrower panel.
  const paletteGrid = 'class:"grid grid-cols-6 gap-x-1 gap-y-4"';
  replace(paletteGrid, paletteGrid + ',style:{gridTemplateColumns:"var(--leetanki-pdf-color-columns, repeat(6, minmax(0, 1fr)))"}', 2);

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
    const bundle = customizePdfViewer(await readFile(bundlePath, 'utf8'));
    await mkdir(destination, { recursive: true });
    // Keep the viewer's worker, WASM and module chunks together so all assets are self-hosted.
    await cp(source, destination, { recursive: true });
    await writeFile(resolve(destination, bundlePath.slice(source.length + 1)), bundle);
  },
});
console.log(`${changed ? 'Prepared' : 'Reusing'} local PDF reader assets.`);

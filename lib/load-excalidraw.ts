type CanvasRuntime = typeof import('./excalidraw-runtime');
let loaded: Promise<CanvasRuntime> | undefined;

function drawingStyles() {
  return new Promise<void>((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = '/excalidraw/index.css';
    link.onload = () => resolve();
    link.onerror = () => { link.remove(); reject(new Error('Could not load drawing styles.')); };
    document.head.append(link);
  });
}

/** Load the same prepared runtime for interactive boards and PNG exports. */
export function loadExcalidraw(): Promise<CanvasRuntime> {
  if (!loaded) {
    (window as Window & { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = '/excalidraw/';
    const moduleUrl = '/excalidraw/canvas.js';
    loaded = Promise.all([
      drawingStyles(),
      import(/* webpackIgnore: true */ /* turbopackIgnore: true */ moduleUrl) as Promise<CanvasRuntime>,
    ]).then(([, runtime]) => runtime).catch((error) => { loaded = undefined; throw error; });
  }
  return loaded;
}

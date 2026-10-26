import type { monaco } from './monaco-editor';

let loaded: Promise<{ monaco: typeof monaco }> | undefined;
function editorStyles(): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/monaco/editor.css';
    link.onload = () => resolve();
    link.onerror = () => { link.remove(); reject(new Error('Could not load the code editor stylesheet.')); };
    document.head.append(link);
  });
}

/** Prepared by esbuild at install/startup; Next need not compile Monaco per route. */
export function loadMonaco(): Promise<{ monaco: typeof monaco }> {
  if (!loaded) {
    const moduleUrl = '/monaco/editor.js';
    loaded = Promise.all([
      editorStyles(),
      import(/* webpackIgnore: true */ moduleUrl) as Promise<{ monaco: typeof monaco }>,
    ]).then(([, module]) => module).catch((error) => { loaded = undefined; throw error; });
  }
  return loaded;
}

// Retain the full editor UI (suggestions, rename, context menu, command palette)
// without registering every language and the unrelated JS/TS/CSS/HTML services.
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/edcore.main';
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution';

self.MonacoEnvironment = {
  getWorker: () => new Worker('/monaco/editor.worker.js', { name: 'monaco-editor' }),
};

monaco.editor.defineTheme('leet-anki', {
  base: 'vs-dark', inherit: true, rules: [],
  colors: {
    'editor.background': '#0b0d12',
    'editor.foreground': '#e2e8f0',
    'editorLineNumber.foreground': '#4b5563',
    'editorIndentGuide.background1': '#293142',
    'editorIndentGuide.activeBackground1': '#606b89',
    'editorSuggestWidget.selectedBackground': '#164366',
    'menu.background': '#20242d',
  },
});

export { monaco };

// Retain the full editor UI (suggestions, rename, context menu, command palette)
// with notebook syntax grammars, without the unrelated JS/TS/CSS/HTML services.
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/edcore.main';
import 'monaco-editor/esm/vs/basic-languages/python/python.contribution';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution';
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution';
import 'monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution';
import 'monaco-editor/esm/vs/basic-languages/csharp/csharp.contribution';
import 'monaco-editor/esm/vs/basic-languages/go/go.contribution';
import 'monaco-editor/esm/vs/basic-languages/rust/rust.contribution';
import 'monaco-editor/esm/vs/basic-languages/ruby/ruby.contribution';
import 'monaco-editor/esm/vs/basic-languages/php/php.contribution';
import 'monaco-editor/esm/vs/basic-languages/kotlin/kotlin.contribution';
import 'monaco-editor/esm/vs/basic-languages/swift/swift.contribution';
import 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution';
import 'monaco-editor/esm/vs/basic-languages/shell/shell.contribution';
import 'monaco-editor/esm/vs/basic-languages/yaml/yaml.contribution';
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution';

// Syntax support only: notebook languages do not start JS/TS/HTML/CSS service workers.
monaco.languages.register({ id: 'json' });
monaco.languages.setMonarchTokensProvider('json', {
  tokenizer: { root: [[/"([^"\\]|\\.)*"(?=\s*:)/, 'key'], [/"([^"\\]|\\.)*"/, 'string'], [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'], [/\b(?:true|false|null)\b/, 'keyword'], [/[{}[\]:,]/, 'delimiter']] },
});
monaco.languages.setLanguageConfiguration('json', { brackets: [['{', '}'], ['[', ']']], autoClosingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '"', close: '"' }] });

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

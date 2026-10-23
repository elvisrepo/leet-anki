import type * as Monaco from 'monaco-editor';
import { MonacoPyrightProvider } from 'monaco-pyright-lsp';
import { version } from 'monaco-pyright-lsp/package.json';
import { prioritizePythonCompletions } from './python-completions';
import {
  mapPythonPositions, preparePythonSource, PYTHON_DOCUMENT_URI,
  PROBLEM_TYPE_STUBS, PYTHON_ANALYSIS_CONFIG, type PythonSource,
} from './python-language-source';

export type PythonLanguageStatus = 'loading' | 'ready' | 'error';
type RpcMessage = {
  jsonrpc?: string; id?: string | number; method?: string;
  params?: {
    textDocument?: { uri: string; version: number; text?: string };
    contentChanges?: { text: string }[];
    uri?: string; version?: number; settings?: unknown;
    diagnostics?: { range: { start: { line: number }; end: { line: number } } }[];
  };
  result?: unknown;
};
type LspRange = { start: { line: number; character: number }; end: { line: number; character: number } };
type LspLocation = { uri: string; range: LspRange };

/** Translate the virtual helper import at the protocol boundary, including rename edits. */
export function createPythonMessageMapper() {
  const requests = new Map<string | number, PythonSource>();
  const versions = new Map<number, PythonSource>();
  let source = preparePythonSource('');
  return {
    outgoing(message: RpcMessage): RpcMessage {
      const copy = structuredClone(message);
      const params = copy.params;
      if (copy.method === 'workspace/didChangeConfiguration' && params) {
        params.settings = { python: { pythonVersion: PYTHON_ANALYSIS_CONFIG.pythonVersion, pythonPlatform: 'All', analysis: {
          ...PYTHON_ANALYSIS_CONFIG, typeshedPaths: ['/typeshed-fallback'], autoImportCompletions: false,
          diagnosticSeverityOverrides: PYTHON_ANALYSIS_CONFIG,
        } } };
      } else if (copy.method === 'textDocument/didOpen' && params?.textDocument) {
        source = preparePythonSource(params.textDocument.text ?? '');
        params.textDocument.text = source.text;
        versions.set(params.textDocument.version, source);
      } else if (copy.method === 'textDocument/didChange' && params?.textDocument && params.contentChanges) {
        source = preparePythonSource(params.contentChanges[0].text);
        params.contentChanges = [{ text: source.text }];
        versions.set(params.textDocument.version, source);
        if (versions.size > 20) versions.delete(versions.keys().next().value!);
      } else if (copy.method && params) {
        copy.params = mapPythonPositions(params, source, 'to') as RpcMessage['params'];
      }
      if (copy.id !== undefined && copy.method) requests.set(copy.id, source);
      return copy;
    },
    incoming(message: RpcMessage): boolean {
      if (message.id !== undefined) {
        const requestSource = requests.get(message.id);
        requests.delete(message.id);
        if (requestSource && message.result) message.result = mapPythonPositions(message.result, requestSource, 'from');
      } else if (message.method === 'textDocument/publishDiagnostics' && message.params) {
        if (message.params.uri !== PYTHON_DOCUMENT_URI) return false;
        const mapping = message.params.version === undefined ? source : versions.get(message.params.version);
        if (!mapping) return false;
        message.params.diagnostics = message.params.diagnostics?.filter((d) => d.range.start.line !== mapping.importLine);
        message.params = mapPythonPositions(message.params, mapping, 'from') as RpcMessage['params'];
      }
      return true;
    },
  };
}

export function createPythonLanguageService(
  monaco: typeof Monaco,
  editor: Monaco.editor.IStandaloneCodeEditor,
  onStatus: (status: PythonLanguageStatus) => void,
): { dispose(): void } {
  const model = editor.getModel()!;
  const provider = new MonacoPyrightProvider(`/python-language/${version}/worker.js`, {
    typeStubs: { '_leet_anki.pyi': PROBLEM_TYPE_STUBS },
    features: { hover: false, completion: false, signatureHelp: false, diagnostic: false, rename: false, findDefinition: false },
  });
  const client = provider.lspClient;
  const worker = client.worker;
  const mapper = createPythonMessageMapper();
  const originalPost = worker.postMessage.bind(worker);
  worker.postMessage = (message: RpcMessage) => {
    // The upstream client doesn't update its docText cache after didChange.
    // Keep it in sync so hover/completion requests don't resend unchanged code
    // and diagnostics can be checked against the currently visible document.
    if (message.method === 'textDocument/didChange') {
      client.docText = message.params?.contentChanges?.[0]?.text ?? '';
    }
    originalPost(message.jsonrpc ? mapper.outgoing(message) : message);
  };
  worker.addEventListener('message', (event: MessageEvent<RpcMessage>) => {
    if (event.data.jsonrpc && !mapper.incoming(event.data)) event.stopImmediatePropagation();
  });
  const registrations: Monaco.IDisposable[] = [];
  let disposed = false;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const selector = [{ language: 'python', scheme: 'file', pattern: '**/untitled' }];
  const range = (value: LspRange) => provider.convertRange(value);
  const isOurModel = (candidate: Monaco.editor.ITextModel) => candidate === model && !disposed && !failed;
  const clear = () => {
    if (timer) clearTimeout(timer);
    registrations.splice(0).forEach((registration) => registration.dispose());
    client.connection?.dispose();
    worker.terminate();
    if (!model.isDisposed()) monaco.editor.setModelMarkers(model, 'Pyright', []);
  };
  const fail = () => {
    if (disposed || failed) return;
    failed = true;
    clear();
    onStatus('error');
  };
  worker.onerror = fail;
  worker.onmessageerror = fail;
  onStatus('loading');
  const startupTimeout = setTimeout(fail, 30000);
  const sync = () => {
    if (disposed || failed || model.isDisposed()) return;
    void client.updateDocVersion(model.getValue()).catch(fail);
  };

  void provider.init(monaco).then(async () => {
    clearTimeout(startupTimeout);
    if (disposed || failed) { client.connection?.dispose(); return; }
    const safe = <T>(promise: Promise<T>, fallback: T) => promise.catch(() => fallback);
    registrations.push(
      monaco.languages.registerCompletionItemProvider(selector, {
        triggerCharacters: ['.', '[', '"', "'"],
        provideCompletionItems: async (candidate, position) => {
          if (!isOurModel(candidate)) return { suggestions: [] };
          const result = await safe(provider.onCompletionRequest(candidate, position), { suggestions: [] });
          return { ...result, suggestions: prioritizePythonCompletions(result.suggestions, candidate.getValue(), candidate.getOffsetAt(position)) };
        },
        resolveCompletionItem: (item) => safe(provider.onResolveCompletion(item), item),
      }),
      monaco.languages.registerHoverProvider(selector, {
        provideHover: (candidate, position) => isOurModel(candidate) ? safe(provider.onHover(candidate, position), null) : null,
      }),
      monaco.languages.registerSignatureHelpProvider(selector, {
        signatureHelpTriggerCharacters: ['(', ','], signatureHelpRetriggerCharacters: [','],
        provideSignatureHelp: (candidate, position) => isOurModel(candidate) ? safe(provider.onSignatureHelp(candidate, position), null) : null,
      }),
      monaco.languages.registerDefinitionProvider(selector, {
        provideDefinition: (candidate, position, token) => isOurModel(candidate)
          ? safe(provider.provideDefinition(candidate, position, token), null) : null,
      }),
      monaco.languages.registerRenameProvider(selector, {
        provideRenameEdits: async (candidate, position, newName) => {
          if (!isOurModel(candidate)) return null;
          const result = await safe(client.rename(candidate.getValue(), provider.convertLspPosition(position), newName), null);
          const edits = result?.changes?.[PYTHON_DOCUMENT_URI] ?? result?.documentChanges?.flatMap((change) =>
            'textDocument' in change && change.textDocument.uri === PYTHON_DOCUMENT_URI ? change.edits : []) ?? [];
          return { edits: edits.map((edit) => ({ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: range(edit.range), text: edit.newText } })) };
        },
      }),
      monaco.languages.registerReferenceProvider(selector, {
        provideReferences: async (candidate, position, context) => {
          if (!isOurModel(candidate)) return [];
          await client.updateDocVersion(candidate.getValue());
          const result = await safe(client.connection.sendRequest<LspLocation[] | null>('textDocument/references', {
            textDocument: client.getDocIdentifier(), position: provider.convertLspPosition(position), context,
          }), null);
          return (result ?? []).filter((item) => item.uri === PYTHON_DOCUMENT_URI).map((item) => ({ uri: model.uri, range: range(item.range) }));
        },
      }),
    );
    await client.setupDiagnosticsCallback((diagnostics) => {
      if (disposed || failed || model.isDisposed() || client.docText !== model.getValue()) return;
      monaco.editor.setModelMarkers(model, 'Pyright', diagnostics.map((diagnostic) => ({
        ...range(diagnostic.range), severity: provider.convertSeverity(diagnostic.severity ?? 1), message: diagnostic.message,
      })));
    });
    registrations.push(model.onDidChangeContent(() => {
      monaco.editor.setModelMarkers(model, 'Pyright', []);
      if (timer) clearTimeout(timer);
      timer = setTimeout(sync, 350);
    }));
    sync();
    onStatus('ready');
  }).catch(fail);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(startupTimeout);
      if (!failed) clear();
    },
  };
}

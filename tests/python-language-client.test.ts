import { describe, expect, it } from 'vitest';
import { createPythonMessageMapper } from '../lib/python-language-client';
import { PYTHON_DOCUMENT_URI, PYTHON_PRELUDE } from '../lib/python-language-source';

describe('Monaco Python protocol mapping', () => {
  it('adds platform types only to analyzed code and disables unrelated auto-import suggestions', () => {
    const mapper = createPythonMessageMapper();
    const original = { jsonrpc: '2.0', method: 'textDocument/didOpen', params: {
      textDocument: { uri: PYTHON_DOCUMENT_URI, version: 1, text: 'value = 1' },
    } };
    expect(mapper.outgoing(original).params?.textDocument?.text).toBe(PYTHON_PRELUDE + 'value = 1');
    expect(original.params.textDocument.text).toBe('value = 1');
    expect(mapper.outgoing({ method: 'workspace/didChangeConfiguration', params: {} }).params?.settings)
      .toMatchObject({ python: { analysis: { autoImportCompletions: false } } });
  });

  it('maps completion requests and rename edits back to visible positions', () => {
    const mapper = createPythonMessageMapper();
    mapper.outgoing({ method: 'textDocument/didOpen', params: {
      textDocument: { uri: PYTHON_DOCUMENT_URI, version: 1, text: 'def solve(nums):\n    return nums' },
    } });
    const request = mapper.outgoing({ id: 2, method: 'textDocument/rename', params: {
      textDocument: { uri: PYTHON_DOCUMENT_URI, version: 1 },
      ...{ position: { line: 1, character: 12 } },
    } });
    expect(request.params).toMatchObject({ position: { line: 2, character: 12 } });
    const response = { id: 2, result: { changes: { [PYTHON_DOCUMENT_URI]: [{
      range: { start: { line: 2, character: 11 }, end: { line: 2, character: 15 } }, newText: 'values',
    }] } } };
    expect(mapper.incoming(response)).toBe(true);
    expect(response.result.changes[PYTHON_DOCUMENT_URI][0].range.start.line).toBe(1);
  });

  it('filters hidden diagnostics and uses the layout for each document version', () => {
    const mapper = createPythonMessageMapper();
    mapper.outgoing({ method: 'textDocument/didOpen', params: {
      textDocument: { uri: PYTHON_DOCUMENT_URI, version: 1, text: 'missing' },
    } });
    mapper.outgoing({ method: 'textDocument/didChange', params: {
      textDocument: { uri: PYTHON_DOCUMENT_URI, version: 2 },
      contentChanges: [{ text: 'from __future__ import annotations\nmissing' }],
    } });
    const response = { method: 'textDocument/publishDiagnostics', params: {
      uri: PYTHON_DOCUMENT_URI, version: 1, diagnostics: [
        { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } },
        { range: { start: { line: 1, character: 0 }, end: { line: 1, character: 7 } } },
      ],
    } };
    expect(mapper.incoming(response)).toBe(true);
    expect(response.params.diagnostics).toEqual([
      { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 7 } } },
    ]);
    expect(mapper.incoming({ method: 'textDocument/publishDiagnostics', params: { uri: 'file:///typings/other.pyi', diagnostics: [] } })).toBe(false);
  });
});

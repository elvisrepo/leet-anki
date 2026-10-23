import { describe, expect, it } from 'vitest';
import {
  preparePythonSource, toPythonPosition, fromPythonPosition, mapPythonPositions,
  PYTHON_DOCUMENT_URI, PYTHON_PRELUDE,
} from '../lib/python-language-source';

describe('Python analysis source mapping', () => {
  it('adds editor-only platform types without changing the visible code', () => {
    const code = 'def solve(nums: List[int]):\n    return missing';
    const source = preparePythonSource(code);
    expect(source.text).toBe(PYTHON_PRELUDE + code);
    expect(source.importLine).toBe(0);
    const userPosition = { line: 1, character: 11 };
    expect(toPythonPosition(userPosition, source)).toEqual({ line: 2, character: 11 });
    expect(fromPythonPosition({ line: 2, character: 11 }, source)).toEqual(userPosition);
  });

  it('places helper imports after future imports and module docstrings', () => {
    const header = '"""Module documentation."""\nfrom __future__ import (\n    annotations,\n)\n';
    const code = header + 'def solve(nums: List[int]):\n    return missing';
    const source = preparePythonSource(code);
    expect(source.text).toBe(header + PYTHON_PRELUDE + code.slice(header.length));
    expect(source.importLine).toBe(4);
    for (let line = 0; line < 6; line++) {
      const pos = { line, character: 2 };
      expect(fromPythonPosition(toPythonPosition(pos, source), source)).toEqual(pos);
    }
    expect(preparePythonSource('from __future__ import annotations').text)
      .toBe('from __future__ import annotations\n' + PYTHON_PRELUDE);
  });

  it('maps diagnostic ranges and completion edits but preserves opaque server data and other files', () => {
    const source = preparePythonSource('x = missing');
    const diagnostic = {
      uri: PYTHON_DOCUMENT_URI,
      diagnostics: [{ range: { start: { line: 1, character: 4 }, end: { line: 1, character: 11 } } }],
    };
    expect(mapPythonPositions(diagnostic, source, 'from')).toMatchObject({
      diagnostics: [{ range: { start: { line: 0, character: 4 }, end: { line: 0, character: 11 } } }],
    });
    const completion = {
      textEdit: { range: { start: { line: 1, character: 4 }, end: { line: 1, character: 6 } }, newText: 'missing' },
      data: { position: { line: 1, character: 4 } },
    };
    expect(mapPythonPositions(completion, source, 'from')).toMatchObject({
      textEdit: { range: { start: { line: 0, character: 4 } } },
      data: { position: { line: 1, character: 4 } },
    });
    const external = { uri: 'file:///typeshed/builtins.pyi', range: completion.textEdit.range };
    expect(mapPythonPositions(external, source, 'from')).toEqual(external);
  });
});

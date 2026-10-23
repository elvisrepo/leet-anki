import { pythonLanguage } from '@codemirror/lang-python';

export const PYTHON_DOCUMENT_URI = 'file:///untitled';
export const PYTHON_PRELUDE = 'from _leet_anki import *\n';

/** Editor-only definitions for the names supplied by coding-problem platforms. */
export const PROBLEM_TYPE_STUBS = `
from typing import Any, Callable, DefaultDict, Deque, Dict, FrozenSet, Iterable, Iterator, List, Optional, Set, Tuple, Union

__all__ = ["Any", "Callable", "DefaultDict", "Deque", "Dict", "FrozenSet", "Iterable", "Iterator", "List", "Optional", "Set", "Tuple", "Union", "ListNode", "TreeNode", "Node"]

class ListNode:
    val: int
    next: Optional[ListNode]
    def __init__(self, val: int = 0, next: Optional[ListNode] = None) -> None: ...

class TreeNode:
    val: int
    left: Optional[TreeNode]
    right: Optional[TreeNode]
    def __init__(self, val: int = 0, left: Optional[TreeNode] = None, right: Optional[TreeNode] = None) -> None: ...

# Node shapes vary between graph, random-pointer-list, and tree problems.
class Node:
    val: int
    next: Optional[Node]
    random: Optional[Node]
    neighbors: List[Node]
    children: List[Node]
    left: Optional[Node]
    right: Optional[Node]
    def __init__(self, val: int = 0, *args: Any, **kwargs: Any) -> None: ...
`;

export interface PythonSource {
  text: string;
  /** Zero-based line where the single hidden import was inserted. */
  importLine: number;
}

/** Keep future imports legal, including parenthesized imports and module docstrings. */
export function preparePythonSource(code: string): PythonSource {
  let insertAt = 0;
  for (let node = pythonLanguage.parser.parse(code).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === 'ImportStatement' && /^from\s+__future__\s+import\b/.test(code.slice(node.from, node.to))) {
      const endOfLine = code.indexOf('\n', node.to);
      insertAt = endOfLine < 0 ? code.length : endOfLine + 1;
    }
  }
  const header = code.slice(0, insertAt);
  const separator = header && !header.endsWith('\n') ? '\n' : '';
  return {
    text: header + separator + PYTHON_PRELUDE + code.slice(insertAt),
    importLine: (header + separator).split('\n').length - 1,
  };
}

interface Position { line: number; character: number }
export function toPythonPosition(position: Position, source: PythonSource): Position {
  return { ...position, line: position.line >= source.importLine ? position.line + 1 : position.line };
}
export function fromPythonPosition(position: Position, source: PythonSource): Position {
  return { ...position, line: position.line > source.importLine ? position.line - 1 : position.line };
}

/** Translate LSP positions, leaving the server's opaque completion data intact. */
export function mapPythonPositions(value: unknown, source: PythonSource, direction: 'to' | 'from'): unknown {
  if (Array.isArray(value)) return value.map((item) => mapPythonPositions(item, source, direction));
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  if (typeof record.line === 'number' && typeof record.character === 'number') {
    const position = record as unknown as Position;
    return direction === 'to' ? toPythonPosition(position, source) : fromPythonPosition(position, source);
  }
  // Locations in standard-library stubs refer to a different file.
  if (typeof record.uri === 'string' && record.uri !== PYTHON_DOCUMENT_URI) return value;
  return Object.fromEntries(Object.entries(record).map(([key, item]) => [
    key, key === 'data' ? item : mapPythonPositions(item, source, direction),
  ]));
}

export const PYTHON_ANALYSIS_CONFIG = {
  pythonVersion: '3.13',
  typeshedPath: '/typeshed-fallback',
  typeCheckingMode: 'basic',
  diagnosticMode: 'openFilesOnly',
  reportMissingImports: 'warning',
  reportMissingModuleSource: false,
  reportUnusedImport: false,
  reportUnusedVariable: false,
  reportUnusedParameter: false,
};


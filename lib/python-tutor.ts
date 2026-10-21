export const MAX_TUTOR_SOURCE_CHARS = 2000;
export const MAX_TUTOR_URL_CHARS = 5600;

const TUTOR_ORIGIN = 'https://pythontutor.com';

export interface TutorUrlResult {
  url: string;
  error: string | null;
  sourceLength: number;
}

export function buildTutorSource(code: string, invocation: string): string {
  const source = code.trimEnd();
  const call = invocation.trim();
  return call ? `${source}\n\n${call}\n` : `${source}\n`;
}

export function suggestTutorInvocation(code: string): string {
  const method = findMainMethod(code);
  if (!method || hasTopLevelInvocation(code, method)) return '';
  const args = method.params.map(parameterPlaceholder).filter(Boolean).join(', ');
  const target = /class\s+Solution\b/.test(code) ? `Solution().${method.name}` : method.name;
  return `print(${target}(${args}))`;
}

function hasTopLevelInvocation(code: string, method: MainMethod): boolean {
  const name = method.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const target = /class\s+Solution\b/.test(code) ? `(?:Solution\\(\\)\\.)?${name}` : name;
  return new RegExp(`^(?:print\\s*\\(\\s*)?${target}\\s*\\(`, 'm').test(code);
}

export function buildPythonTutorUrl(
  code: string,
  invocation: string,
  page: 'iframe-embed.html' | 'visualize.html' = 'iframe-embed.html',
): TutorUrlResult {
  const source = buildTutorSource(code, invocation);
  if (!source.trim()) {
    return { url: '', error: 'Write some code first.', sourceLength: 0 };
  }
  if (source.length > MAX_TUTOR_SOURCE_CHARS) {
    return {
      url: '',
      error: `Python Tutor works best with short snippets. Shorten the code and call to ${MAX_TUTOR_SOURCE_CHARS.toLocaleString()} characters or fewer (currently ${source.length.toLocaleString()}).`,
      sourceLength: source.length,
    };
  }
  const url = `${TUTOR_ORIGIN}/${page}#code=${encodeURIComponent(source)}&mode=display&py=311&cumulative=false&curInstr=0`;
  if (url.length > MAX_TUTOR_URL_CHARS) {
    return {
      url: '',
      error: 'The visualization link is too long. Shorten the code or the call.',
      sourceLength: source.length,
    };
  }
  return { url, error: null, sourceLength: source.length };
}

interface MainMethod {
  name: string;
  params: string[];
}

function findMainMethod(code: string): MainMethod | null {
  const classMatch = /class\s+Solution\b/.exec(code);
  const searchStart = classMatch ? classMatch.index + classMatch[0].length : 0;
  const tail = code.slice(searchStart);
  const definition = /^[ \t]*def[ \t]+([A-Za-z_]\w*)[ \t]*\(/gm;

  let match: RegExpExecArray | null;
  while ((match = definition.exec(tail))) {
    if (match[1].startsWith('__')) continue;
    const open = searchStart + match.index + match[0].lastIndexOf('(');
    const close = findMatchingParen(code, open);
    if (close === -1) continue;
    return {
      name: match[1],
      params: splitTopLevel(code.slice(open + 1, close), ','),
    };
  }
  return null;
}

function parameterPlaceholder(parameter: string): string {
  const declaration = splitTopLevel(parameter, '=')[0].trim();
  if (!declaration || declaration === '/' || declaration === '*') return '';
  const pieces = splitTopLevel(declaration, ':');
  const rawName = pieces[0].trim();
  if (!rawName || rawName === 'self' || rawName === 'cls' || rawName.startsWith('*')) return '';
  return placeholderForType(pieces.slice(1).join(':').trim());
}

function placeholderForType(type: string): string {
  const compact = type.replace(/\s+/g, '');
  if (!compact) return 'None';
  if (/^Optional\[.+\]$/.test(compact)) return 'None';

  if (/^(list|List|Sequence|Iterable)\[(list|List)\[int\]\]$/.test(compact)) {
    return '[[1, 2], [3, 4]]';
  }
  if (/^(list|List|Sequence|Iterable)\[(list|List)\[str\]\]$/.test(compact)) {
    return '[["a", "b"], ["c", "d"]]';
  }
  if (/^(list|List|Sequence|Iterable)\[int\]$/.test(compact)) return '[1, 2, 3]';
  if (/^(list|List|Sequence|Iterable)\[str\]$/.test(compact)) return '["a", "b"]';
  if (/^(list|List|Sequence|Iterable)\[float\]$/.test(compact)) return '[1.0, 2.0]';
  if (/^(list|List|Sequence|Iterable)\[bool\]$/.test(compact)) return '[True, False]';
  if (/^(list|List|Sequence|Iterable)\[.+\]$/.test(compact)) return '[]';
  if (/^(dict|Dict|Mapping)\[.+\]$/.test(compact)) return '{}';
  if (/^(set|Set|frozenset)\[.+\]$/.test(compact)) return 'set()';
  if (/^(tuple|Tuple)\[.+\]$/.test(compact)) return '()';

  switch (compact) {
    case 'int':
      return '1';
    case 'float':
      return '1.0';
    case 'bool':
      return 'True';
    case 'str':
      return '"abc"';
    case 'bytes':
      return 'b"abc"';
    case 'ListNode':
    case 'TreeNode':
      return 'None';
    default:
      return 'None';
  }
}

function findMatchingParen(value: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let index = open; index < value.length; index++) {
    const char = value[index];
    if (quote) {
      if (char === '\\') index++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '(') depth++;
    else if (char === ')') {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function splitTopLevel(value: string, separator: ',' | ':' | '='): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;

  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (quote) {
      if (char === '\\') index++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '(' || char === '[' || char === '{') depth++;
    else if (char === ')' || char === ']' || char === '}') depth = Math.max(0, depth - 1);
    else if (char === separator && depth === 0) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }

  parts.push(value.slice(start));
  return parts;
}

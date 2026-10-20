import sanitizeHtml from 'sanitize-html';

export const LEETCODE_GRAPHQL_URL = 'https://leetcode.com/graphql';
export const MAX_DESCRIPTION_CHARS = 400_000;
export const MAX_STARTER_CODE_CHARS = 20_000;

const DESCRIPTION_QUERY = `query leetankiDescription($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    content
    codeSnippets { lang langSlug code }
  }
}`;

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'em', 'b', 'i', 'u', 's', 'code', 'pre', 'ul', 'ol', 'li',
  'sup', 'sub', 'img', 'a', 'span', 'blockquote', 'hr', 'div',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'table', 'thead', 'tbody', 'tr', 'td', 'th',
];

/**
 * LeetCode renders some statements with examples as a flat run of paragraphs
 * ("Example 1:" then Input/Output/Explanation). Wrap each run in a styled box so
 * it reads like the site; statements already using <pre> examples are left alone.
 */
export function groupExampleBlocks(html: string): string {
  return html.replace(
    /<p><strong(?: class="example")?>\s*(Example\s+\d+:)\s*<\/strong><\/p>([\s\S]*?)(?=<p><strong(?: class="example")?>\s*(?:Example\s+\d+:|Constraints:|Follow[\s-]?up:)\s*<\/strong><\/p>|$)/gi,
    (match, heading: string, body: string) => {
      if (/<(?:pre|div)[\s>]/i.test(body)) return match;
      return `<p><strong>${heading}</strong></p><div class="example">${body.trim()}</div>`;
    },
  );
}

/** Strip everything but the statement itself: no scripts, no classes, no event handlers. */
export function sanitizeDescriptionHtml(html: string): string {
  return sanitizeHtml(groupExampleBlocks(html), {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
      div: ['class'],
    },
    allowedClasses: {
      div: ['example', 'example-block'],
    },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: true,
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noreferrer' }),
    },
  });
}

export type DescriptionResult =
  | { ok: true; html: string; python3: string | null }
  | { ok: false; error: string };

export function titleSlugFromUrl(url: string): string | null {
  try {
    const match = new URL(url).pathname.match(/^\/problems\/([^/]+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/** Pull the Python 3 starter snippet out of the GraphQL `codeSnippets` array. */
export function extractPython3Starter(question: unknown): string | null {
  if (typeof question !== 'object' || question === null) return null;
  const snippets = (question as { codeSnippets?: unknown }).codeSnippets;
  if (!Array.isArray(snippets)) return null;
  const snippet = snippets.find(
    (entry): entry is { code: string } =>
      typeof entry === 'object' &&
      entry !== null &&
      (entry as { langSlug?: unknown }).langSlug === 'python3' &&
      typeof (entry as { code?: unknown }).code === 'string',
  );
  if (!snippet) return null;
  const code = snippet.code.replace(/\r\n/g, '\n').trimEnd();
  return code.length > 0 && code.length <= MAX_STARTER_CODE_CHARS ? code : null;
}

/** Parse + validate a `question(titleSlug)` GraphQL response body. */
export function extractDescription(payload: unknown): DescriptionResult {
  if (typeof payload !== 'object' || payload === null) {
    return { ok: false, error: 'Unexpected response from LeetCode.' };
  }
  const data = (payload as { data?: unknown }).data;
  if (typeof data !== 'object' || data === null) {
    const errors = (payload as { errors?: { message?: string }[] }).errors;
    const message = Array.isArray(errors) && errors[0]?.message ? `: ${errors[0].message}` : '.';
    return { ok: false, error: `LeetCode returned no description${message}` };
  }
  const question = (data as { question?: unknown }).question;
  const content =
    typeof question === 'object' && question !== null
      ? (question as { content?: unknown }).content
      : null;
  if (typeof content !== 'string' || content.trim() === '') {
    return { ok: false, error: 'No description found — it may be premium-only. Open it on LeetCode.' };
  }
  const html = sanitizeDescriptionHtml(content);
  if (html.length > MAX_DESCRIPTION_CHARS) {
    return { ok: false, error: 'Description too long to cache.' };
  }
  return { ok: true, html, python3: extractPython3Starter(question) };
}

export async function fetchLeetcodeDescription(titleSlug: string): Promise<DescriptionResult> {
  let response: Response;
  try {
    response = await fetch(LEETCODE_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Referer: `https://leetcode.com/problems/${titleSlug}/`,
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      body: JSON.stringify({ query: DESCRIPTION_QUERY, variables: { titleSlug } }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, error: 'Could not reach LeetCode — check your connection and retry.' };
  }
  if (!response.ok) {
    return { ok: false, error: `LeetCode responded with ${response.status}. Try again later.` };
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, error: 'LeetCode sent an unreadable response.' };
  }
  return extractDescription(payload);
}

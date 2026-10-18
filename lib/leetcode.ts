import sanitizeHtml from 'sanitize-html';

export const LEETCODE_GRAPHQL_URL = 'https://leetcode.com/graphql';
export const MAX_DESCRIPTION_CHARS = 400_000;

const DESCRIPTION_QUERY = `query leetankiDescription($titleSlug: String!) {
  question(titleSlug: $titleSlug) { content }
}`;

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'em', 'b', 'i', 'u', 's', 'code', 'pre', 'ul', 'ol', 'li',
  'sup', 'sub', 'img', 'a', 'span', 'blockquote', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'table', 'thead', 'tbody', 'tr', 'td', 'th',
];

/** Strip everything but the statement itself: no scripts, no classes, no event handlers. */
export function sanitizeDescriptionHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height'],
    },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: true,
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noreferrer' }),
    },
  });
}

export type DescriptionResult = { ok: true; html: string } | { ok: false; error: string };

export function titleSlugFromUrl(url: string): string | null {
  try {
    const match = new URL(url).pathname.match(/^\/problems\/([^/]+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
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
  return { ok: true, html };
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

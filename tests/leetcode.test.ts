import { describe, expect, it } from 'vitest';
import {
  extractDescription,
  sanitizeDescriptionHtml,
  titleSlugFromUrl,
} from '../lib/leetcode';

describe('titleSlugFromUrl', () => {
  it('extracts the slug from LeetCode problem URLs', () => {
    expect(titleSlugFromUrl('https://leetcode.com/problems/valid-palindrome/')).toBe(
      'valid-palindrome',
    );
    expect(titleSlugFromUrl('https://leetcode.com/problems/two-sum')).toBe('two-sum');
    expect(titleSlugFromUrl('https://leetcode.com/problems/two-sum/description/')).toBe('two-sum');
  });

  it('rejects other URLs', () => {
    expect(titleSlugFromUrl('https://leetcode.com/contest/')).toBeNull();
    expect(titleSlugFromUrl('not a url')).toBeNull();
  });
});

describe('sanitizeDescriptionHtml', () => {
  it('keeps statement markup', () => {
    const html = sanitizeDescriptionHtml(
      '<p>Given <code>s</code>, return <strong>true</strong>.</p>\n' +
        '<pre>\n<strong>Input:</strong> s = "abba"\n</pre>\n' +
        '<ul><li>one</li><li>two</li></ul>' +
        '<p><img src="https://assets.leetcode.com/uploads/2021/01/01/img.png" alt="example" width="300"></p>',
    );
    expect(html).toContain('<strong>true</strong>');
    expect(html).toContain('<code>s</code>');
    expect(html).toContain('<pre>');
    expect(html).toContain('<li>one</li>');
    expect(html).toContain('assets.leetcode.com');
    expect(html).toContain('width="300"');
  });

  it('strips scripts, handlers, classes and javascript URLs', () => {
    const html = sanitizeDescriptionHtml(
      '<p class="hack" onclick="alert(1)">ok</p>' +
        '<script>alert(1)</script>' +
        '<img src="https://x.test/a.png" onerror="alert(1)">' +
        '<a href="javascript:alert(1)">bad</a>' +
        '<iframe src="https://evil.test"></iframe>',
    );
    expect(html).not.toContain('script');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('class=');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('iframe');
    expect(html).toContain('<p>ok</p>');
  });

  it('makes links open in a new tab and allows protocol-relative images', () => {
    const html = sanitizeDescriptionHtml(
      '<a href="https://leetcode.com/problems/two-sum/">link</a>' +
        '<img src="//assets.leetcode.com/uploads/a.png">',
    );
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain('//assets.leetcode.com/uploads/a.png');
  });
});

describe('extractDescription', () => {
  it('returns sanitized html for a valid response', () => {
    const res = extractDescription({
      data: { question: { content: '<p>Hello <script>x</script>world</p>' } },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.html).toBe('<p>Hello world</p>');
    }
  });

  it('reports missing or premium-only content', () => {
    expect(extractDescription({ data: { question: null } })).toEqual({
      ok: false,
      error: 'No description found — it may be premium-only. Open it on LeetCode.',
    });
    expect(extractDescription({ data: { question: { content: '   ' } } })).toMatchObject({
      ok: false,
    });
  });

  it('surfaces GraphQL errors and malformed payloads', () => {
    const withErrors = extractDescription({
      errors: [{ message: 'Cannot query field' }],
    });
    expect(withErrors.ok).toBe(false);
    if (!withErrors.ok) expect(withErrors.error).toContain('Cannot query field');

    expect(extractDescription(null).ok).toBe(false);
    expect(extractDescription('nope').ok).toBe(false);
    expect(extractDescription({ data: { question: { content: 42 } } }).ok).toBe(false);
  });
});

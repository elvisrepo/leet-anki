import { describe, expect, it } from 'vitest';
import {
  extractDescription,
  extractPython3Starter,
  groupExampleBlocks,
  MAX_STARTER_CODE_CHARS,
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

  it('keeps only the example classes on divs', () => {
    const html = sanitizeDescriptionHtml(
      '<div class="example evil"><p>x</p></div><div class="example-block"><p>y</p></div><div class="evil">z</div>',
    );
    expect(html).toContain('<div class="example">');
    expect(html).toContain('<div class="example-block">');
    expect(html).not.toContain('evil');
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

describe('groupExampleBlocks', () => {
  it('wraps paragraph-style example runs in an example box', () => {
    const html =
      '<p><strong>Example 1:</strong></p>' +
      '<p><strong>Input:</strong> nums = [1,2,3,1]</p>' +
      '<p><strong>Output:</strong> true</p>' +
      '<p><strong>Explanation:</strong></p>' +
      '<p>The element 1 occurs twice.</p>' +
      '<p><strong>Constraints:</strong></p><ul><li>x</li></ul>';
    const out = groupExampleBlocks(html);
    expect(out).toContain('<div class="example"><p><strong>Input:</strong> nums = [1,2,3,1]</p>');
    expect(out).toContain('The element 1 occurs twice.</p></div>');
    expect(out.indexOf('</div>')).toBeLessThan(out.indexOf('Constraints:'));
  });

  it('handles class="example" headings and separates consecutive examples', () => {
    const html =
      '<p><strong class="example">Example 1:</strong></p><p><strong>Input:</strong> a</p>' +
      '<p><strong class="example">Example 2:</strong></p><p><strong>Input:</strong> b</p>';
    const out = groupExampleBlocks(html);
    expect(out.match(/<div class="example">/g)).toHaveLength(2);
    expect(out).toContain('<div class="example"><p><strong>Input:</strong> a</p></div>');
    expect(out).toContain('<div class="example"><p><strong>Input:</strong> b</p></div>');
  });

  it('leaves pre-style and already-boxed examples untouched', () => {
    const pre = '<p><strong>Example 1:</strong></p><pre><strong>Input:</strong> x</pre>';
    expect(groupExampleBlocks(pre)).toBe(pre);
    const boxed =
      '<p><strong class="example">Example 1:</strong></p>' +
      '<div class="example-block"><p><strong>Input:</strong> x</p></div>';
    expect(groupExampleBlocks(boxed)).toBe(boxed);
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
      expect(res.python3).toBeNull();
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

  it('extracts the Python 3 starter snippet alongside the html', () => {
    const res = extractDescription({
      data: {
        question: {
          content: '<p>Return <code>true</code>.</p>',
          codeSnippets: [
            { lang: 'Java', langSlug: 'java', code: 'class Solution {}' },
            {
              lang: 'Python3',
              langSlug: 'python3',
              code: 'class Solution:\r\n    def containsDuplicate(self):\r\n        pass\r\n',
            },
          ],
        },
      },
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.python3).toBe('class Solution:\n    def containsDuplicate(self):\n        pass');
    }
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

describe('extractPython3Starter', () => {
  it('returns null when the snippet is missing or malformed', () => {
    expect(extractPython3Starter({ codeSnippets: [] })).toBeNull();
    expect(extractPython3Starter({ codeSnippets: [{ langSlug: 'java', code: 'x' }] })).toBeNull();
    expect(extractPython3Starter({ codeSnippets: [{ langSlug: 'python3', code: 42 }] })).toBeNull();
    expect(extractPython3Starter({ codeSnippets: [{ langSlug: 'python3', code: '   ' }] })).toBeNull();
    expect(extractPython3Starter({})).toBeNull();
    expect(extractPython3Starter(null)).toBeNull();
  });

  it('rejects snippets over the size cap', () => {
    const huge = 'x'.repeat(MAX_STARTER_CODE_CHARS + 1);
    expect(extractPython3Starter({ codeSnippets: [{ langSlug: 'python3', code: huge }] })).toBeNull();
  });
});

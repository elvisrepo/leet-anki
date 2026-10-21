import { describe, expect, it } from 'vitest';
import {
  MAX_TUTOR_SOURCE_CHARS,
  MAX_TUTOR_URL_CHARS,
  buildPythonTutorUrl,
  buildTutorSource,
  suggestTutorInvocation,
} from '../lib/python-tutor';

describe('python tutor integration', () => {
  it('builds a runnable call from the first Solution method', () => {
    const code = [
      'class Solution:',
      '    def containsDuplicate(self, nums: list[int]) -> bool:',
      '        return len(nums) != len(set(nums))',
    ].join('\n');
    expect(suggestTutorInvocation(code)).toBe(
      'print(Solution().containsDuplicate([1, 2, 3]))',
    );
  });

  it('handles multiline signatures, defaults and dropped parameters', () => {
    const code = [
      'class Solution:',
      '    def solve(',
      '        self,',
      '        nums: list[int],',
      '        labels: list[str],',
      '        factor: float = 2.0,',
      '        *args,',
      '    ) -> list[int]:',
      '        return nums',
    ].join('\n');
    expect(suggestTutorInvocation(code)).toBe(
      'print(Solution().solve([1, 2, 3], ["a", "b"], 1.0))',
    );
  });

  it('uses empty containers for untyped collection parameters', () => {
    const code = [
      'class Solution:',
      '    def solve(self, grid: list[list[int]], counts: dict[str, int], extra: Optional[str] = None):',
      '        return grid',
    ].join('\n');
    expect(suggestTutorInvocation(code)).toBe(
      'print(Solution().solve([[1, 2], [3, 4]], {}, None))',
    );
  });

  it('falls back to a plain function when there is no Solution class', () => {
    expect(suggestTutorInvocation('def solve(nums: list[int]):\n    return nums')).toBe(
      'print(solve([1, 2, 3]))',
    );
  });

  it('does not add a second call when the code already calls the function', () => {
    const code = 'def solve(nums: list[int]):\n    return nums\n\nprint(solve([1, 2, 3]))\n';
    expect(suggestTutorInvocation(code)).toBe('');
    expect(suggestTutorInvocation('class Solution:\n    def solve(self, n: int) -> int:\n        return n\n\nprint(Solution().solve(2))')).toBe('');
  });

  it('ignores recursive and commented calls inside the body', () => {
    const code = [
      'def solve(n: int) -> int:',
      '    # print(solve(n - 1))',
      '    return solve(n - 1) if n else 0',
    ].join('\n');
    expect(suggestTutorInvocation(code)).toBe('print(solve(1))');
  });

  it('returns an empty call when no public method exists', () => {
    expect(suggestTutorInvocation('class Solution:\n    def __init__(self):\n        pass')).toBe('');
    expect(suggestTutorInvocation('# just a comment')).toBe('');
  });

  it('appends the call to the code and encodes the deep link', () => {
    const source = buildTutorSource('x = 1 + 2', 'print(x)');
    expect(source).toBe('x = 1 + 2\n\nprint(x)\n');

    const result = buildPythonTutorUrl('x = 1 + 2', 'print(x)');
    expect(result.error).toBeNull();
    expect(result.sourceLength).toBe(source.length);
    expect(result.url).toContain('https://pythontutor.com/iframe-embed.html#code=');
    expect(result.url).toContain('x%20%3D%201%20%2B%202%0A%0Aprint(x)%0A');
    expect(result.url).toContain('mode=display&py=311');
  });

  it('omits an empty call and supports the full-page visualizer URL', () => {
    expect(buildTutorSource('x = 1', '')).toBe('x = 1\n');
    const fullPage = buildPythonTutorUrl('x = 1', '', 'visualize.html');
    expect(fullPage.error).toBeNull();
    expect(fullPage.url).toMatch(/^https:\/\/pythontutor\.com\/visualize\.html#code=/);
  });

  it('rejects empty, oversized and overlong-link snippets', () => {
    expect(buildPythonTutorUrl('', '').error).toMatch(/Write some code/);

    const oversized = 'x = 1\n'.repeat(MAX_TUTOR_SOURCE_CHARS / 6 + 1);
    const tooLong = buildPythonTutorUrl(oversized, '');
    expect(tooLong.url).toBe('');
    expect(tooLong.error).toContain(MAX_TUTOR_SOURCE_CHARS.toLocaleString());

    const pluses = `x = "${'+'.repeat(1900)}"`;
    const longLink = buildPythonTutorUrl(pluses, '');
    expect(longLink.error).toMatch(/link is too long/);
    expect(longLink.url).toBe('');
    expect(`https://pythontutor.com/iframe-embed.html#code=${encodeURIComponent(pluses)}`.length).toBeGreaterThan(
      MAX_TUTOR_URL_CHARS,
    );
  });
});

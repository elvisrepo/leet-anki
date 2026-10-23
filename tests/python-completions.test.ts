import { expect, it } from 'vitest';
import { prioritizePythonCompletions } from '../lib/python-completions';

it('prioritizes parameters and local names ahead of keywords without losing completion metadata', () => {
  const code = 'class Solution:\n    def twoSum(self, nums: List[int], target: int):\n        num = 1\n        n';
  const items = [
    { label: 'nonlocal', sortText: '09.9999.nonlocal', insertText: 'nonlocal', kind: 17 },
    { label: 'not', sortText: '09.9999.not', insertText: 'not', kind: 17 },
    { label: 'nums', sortText: '11.9999.nums', insertText: 'nums', kind: 4 },
    { label: 'num', sortText: '11.9999.num', insertText: 'num', kind: 4 },
  ];
  const result = prioritizePythonCompletions(items, code, code.length).sort((a, b) => a.sortText.localeCompare(b.sortText));
  expect(result.slice(0, 2).map((item) => item.label)).toEqual(['num', 'nums']);
  expect(result.find((item) => item.label === 'nums')).toMatchObject({ insertText: 'nums', kind: 4 });
  expect(items[2].sortText).toBe('11.9999.nums');
});

it('keeps parameters from unrelated functions out of local priority', () => {
  const code = 'def other(unrelated):\n    pass\ndef solve(nums):\n    n';
  const result = prioritizePythonCompletions([{ label: 'nums' }, { label: 'unrelated' }], code, code.length);
  expect(result[0].sortText).toMatch(/^0_/);
  expect(result[1].sortText).toMatch(/^1_/);
});

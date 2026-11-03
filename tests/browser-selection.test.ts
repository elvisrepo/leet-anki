import { expect, it } from 'vitest';
import { selectionProblemSlug } from '../lib/browser-selection';
it('infers a problem only from its detail, solve, or design route', () => {
  for (const suffix of ['', '/solve', '/design']) expect(selectionProblemSlug(`/problems/two-sum${suffix}`)).toBe('two-sum');
  for (const route of ['/problems', '/study/two-sum', '/problems/two-sum/other', '/problems/%E0']) expect(selectionProblemSlug(route)).toBeNull();
});

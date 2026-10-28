import { expect, it } from 'vitest';
import { recallSourcePosition, recallSourceLinkLabel, recallTimestamp } from '../lib/recall-source-label';
it('labels captured source anchors, including a video beginning at zero', () => {
  expect(recallSourcePosition({ seconds: 0 })).toBe('Video · 00:00');
  expect(recallSourceLinkLabel({ seconds: 236 })).toBe('Watch from 03:56 ↗');
  expect(recallTimestamp(3661.9)).toBe('1:01:01');
  expect(recallSourcePosition({ page: 12 })).toBe('PDF · Page 12');
  expect(recallSourceLinkLabel({ page: 12 })).toBe('Open PDF page 12 ↗');
  expect(recallSourcePosition({})).toBeNull();
  expect(recallSourceLinkLabel({})).toBe('Open source ↗');
});

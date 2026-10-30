import { expect, it } from 'vitest';
import { captureSelection, appendCaptureSelection } from '../lib/capture-selection.mjs';

it('accepts only bounded, non-editable HTTP(S) selections and retains the original source', () => {
  expect(captureSelection('  Selected words  ', 'https://example.com/page?q=hello#part', 'A page')).toEqual({ text: 'Selected words', url: 'https://example.com/page?q=hello#part', title: 'A page' });
  for (const url of ['javascript:alert(1)', 'file:///tmp/private', 'https://user:secret@example.com']) expect(captureSelection('text', url, 'Page')).toBeNull();
  expect(captureSelection('secret', 'https://example.com', 'Page', true)).toBeNull();
  expect(captureSelection(' ', 'https://example.com', 'Page')).toBeNull();
  expect(captureSelection('x'.repeat(90001), 'https://example.com', 'Page')).toBeNull();
});

it('appends text and attribution while preserving existing title, identity, image, and destination', () => {
  const selection = captureSelection('A useful passage', 'https://example.com/chapter', 'Reading')!;
  const draft = { id: 'keep', title: 'My draft', text: 'Earlier idea', topicId: 'topic', image: 'keep-image' };
  const result = appendCaptureSelection(draft, selection);
  expect(result).toEqual({ ...draft, text: 'Earlier idea\n\n---\n\nA useful passage\n\nSource: Reading\nhttps://example.com/chapter' });
  expect(draft.text).toBe('Earlier idea');
  expect(appendCaptureSelection({ title: '', text: '' }, selection).title).toBe('Reading');
  expect(() => appendCaptureSelection({ title: '', text: 'x'.repeat(100000) }, selection)).toThrow('Save this draft');
});

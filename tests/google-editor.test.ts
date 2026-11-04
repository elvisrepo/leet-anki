import { expect, it } from 'vitest';
import { googleEditorReference, findGoogleEditorTab } from '../desktop/google-editor.mjs';
it('opens original Docs and Sheets URLs and preserves the selected worksheet', () => {
  expect(googleEditorReference('https://docs.google.com/document/d/example-document/view?usp=sharing')).toEqual({ key: 'document:example-document', url: 'https://docs.google.com/document/d/example-document/edit' });
  expect(googleEditorReference('https://docs.google.com/spreadsheets/u/2/d/example-sheet/edit?gid=123')).toEqual({ key: 'spreadsheets:example-sheet', url: 'https://docs.google.com/spreadsheets/d/example-sheet/edit#gid=123' });
});
it('rejects published previews and URLs outside the supported original documents', () => {
  for (const value of [null, 5, 'javascript:alert(1)', 'http://docs.google.com/document/d/example/edit', 'https://docs.google.com.evil.test/document/d/example/edit', 'https://user:pass@docs.google.com/document/d/example/edit', 'https://docs.google.com:444/document/d/example/edit', 'https://docs.google.com/document/d/e/published/pub', 'https://docs.google.com/spreadsheets/d/published/pubhtml', 'https://docs.google.com/forms/d/example/edit']) expect(googleEditorReference(value)).toBeNull();
});
it('reuses a document tab regardless of sharing parameters or worksheet without matching other files', () => {
  const tabs = [{ id: 1, url: 'https://docs.google.com/document/d/another/edit' }, { id: 2, url: 'https://docs.google.com/spreadsheets/d/example-sheet/edit#gid=456' }];
  const reference = googleEditorReference('https://docs.google.com/spreadsheets/d/example-sheet/edit#gid=123')!;
  expect(findGoogleEditorTab(tabs.values(), reference)?.id).toBe(2);
  expect(findGoogleEditorTab(tabs.values(), googleEditorReference('https://docs.google.com/document/d/example-sheet/edit')!)).toBeUndefined();
});

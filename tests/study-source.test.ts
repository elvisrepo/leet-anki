import { expect, it } from 'vitest';
import { studySource } from '../lib/study-source';

it('prefills safe pages with the supported material kind and editable title', () => {
  expect(studySource('https://example.com/course?a=1#part', '  Lecture  ')).toEqual({ kind: 'external', title: 'Lecture', url: 'https://example.com/course?a=1#part' });
  for (const url of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/playlist?list=PL123456789012']) expect(studySource(url, 'Video')?.kind).toBe('youtube');
  expect(studySource('https://www.youtube.com/', '')?.kind).toBe('external');
  expect(studySource('https://docs.google.com/document/d/abc123/edit', 'Doc')?.kind).toBe('google_docs');
  expect(studySource('https://docs.google.com/spreadsheets/d/abc123/edit#gid=12', 'Sheet')?.kind).toBe('google_sheets');
  expect(studySource('https://example.com', '')?.title).toBe('example.com');
  expect(studySource('https://example.com', 'x'.repeat(500))?.title).toHaveLength(200);
  for (const url of ['javascript:alert(1)', 'file:///tmp/book.pdf', 'https://user:secret@example.com', 'https://example.com/' + 'x'.repeat(8192)]) expect(studySource(url, 'Page')).toBeNull();
});

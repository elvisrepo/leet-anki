import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cache } from 'react';
import { DOC_PAGES, findDocPage, type DocSearchPage } from './docs-catalog';
import { docsHeadings, docsPlainText } from './docs-headings';
export const loadDoc = cache(async (slug: string) => {
  const page = findDocPage(slug); if (!page) return null;
  const content = await readFile(path.join(process.cwd(), 'docs/user-guide', `${page.slug}.md`), 'utf8');
  return { ...page, content, headings: docsHeadings(content), minutes: Math.max(1, Math.ceil(docsPlainText(content).split(/\s+/).length / 180)) };
});
export const docsSearchIndex = cache(async (): Promise<DocSearchPage[]> => Promise.all(DOC_PAGES.map(async page => {
  const doc = (await loadDoc(page.slug))!;
  return { ...page, text: docsPlainText(doc.content), sections: doc.headings.map((heading, index) => ({ id: heading.id, title: heading.title, text: docsPlainText(doc.content.slice(heading.offset, doc.headings[index + 1]?.offset ?? doc.content.length)) })) };
})));

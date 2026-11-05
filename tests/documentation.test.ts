import { expect, it } from 'vitest';
import { readFile, readdir } from 'node:fs/promises';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { DOC_PAGES, docHref, type DocSearchPage } from '../lib/docs-catalog';
import { docsHeadings, docsPlainText } from '../lib/docs-headings';
import { searchDocs } from '../lib/docs-search';
import { appLocation } from '../desktop/workspace-state.mjs';
async function guides() { return Promise.all(DOC_PAGES.map(async page => ({ ...page, content: await readFile(`docs/user-guide/${page.slug}.md`, 'utf8') }))); }
it('ships each catalogued guide with substantive content and valid links to guides and their section anchors', async () => {
  const pages = await guides(), files = await readdir('docs/user-guide');
  expect(files.filter(file => file.endsWith('.md')).sort()).toEqual(DOC_PAGES.map(page => `${page.slug}.md`).sort());
  expect(new Set(DOC_PAGES.map(page => page.slug)).size).toBe(DOC_PAGES.length);
  for (const page of pages) {
    expect(docsPlainText(page.content).split(/\s+/).length, page.slug).toBeGreaterThan(150);
    const links: string[] = [];
    const visit = (value: unknown) => { const node = value as { type: string; url?: string; children?: unknown[] }; if (node.type === 'link' && node.url) links.push(node.url); node.children?.forEach(visit); };
    visit(fromMarkdown(page.content));
    for (const href of links.filter(link => link.startsWith('/docs'))) {
      const url = new URL(href, 'https://leetanki.test'), slug = url.pathname === '/docs' ? 'overview' : url.pathname.slice('/docs/'.length);
      const target = pages.find(item => item.slug === slug); expect(target, `${page.slug} links to ${href}`).toBeDefined();
      if (url.hash) expect(docsHeadings(target!.content).map(heading => heading.id), href).toContain(decodeURIComponent(url.hash.slice(1)));
    }
  }
});
it('builds stable section anchors, ignores code examples, and handles repeated formatted headings', () => {
  expect(docsHeadings('## Keep **your notes**\n\n```md\n## Not a section\n```\n\n## Keep your notes\n\n### One more')).toMatchObject([
    { title: 'Keep your notes', id: 'keep-your-notes', depth: 2 }, { title: 'Keep your notes', id: 'keep-your-notes-2', depth: 2 }, { title: 'One more', id: 'one-more', depth: 3 },
  ]);
});
it('finds real usage instructions through content search and links directly to the relevant section', async () => {
  const index: DocSearchPage[] = (await guides()).map(page => {
    const headings = docsHeadings(page.content);
    return { ...page, text: docsPlainText(page.content), sections: headings.map((heading, index) => ({ ...heading, text: docsPlainText(page.content.slice(heading.offset, headings[index + 1]?.offset ?? page.content.length)) })) };
  });
  expect(searchDocs(index, 'How do I delete a note?')[0].href).toBe('/docs/notes#delete-and-recover');
  expect(searchDocs(index, 'Google Sheets')[0].href).toBe('/docs/study#edit-google-docs-and-sheets');
  expect(searchDocs(index, 'Ctrl+C').some(result => result.href.startsWith('/docs/terminals-and-herdr') || result.href.startsWith('/docs/shortcuts'))).toBe(true);
  expect(searchDocs(index, 'unfindablephantomfeature')).toEqual([]);
  expect(searchDocs(index, '   ')).toEqual([]);
  expect(docHref('overview')).toBe('/docs');
  expect(appLocation('/docs/study#read-a-pdf')).toBe('/docs/study#read-a-pdf');
});

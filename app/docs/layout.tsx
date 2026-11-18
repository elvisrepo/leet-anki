import type { ReactNode } from 'react';
import { DocsSidebar } from '@/components/docs/sidebar';
import { docsSearchIndex } from '@/lib/docs-content';
import s from '@/components/docs/docs.module.css';
export default async function DocsLayout({ children }: { children: ReactNode }) {
  return <div className={`page-centered ${s.shell}`} data-docs-workspace><a href="#docs-article-content" className={s.skipLink}>Skip to article</a><DocsSidebar pages={await docsSearchIndex()} /><div id="docs-article-content" className={s.content} tabIndex={-1}>{children}</div></div>;
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { DOC_PAGES, docHref } from '@/lib/docs-catalog';
import { loadDoc } from '@/lib/docs-content';
import { remarkDocsHeadings } from '@/lib/docs-headings';
import { CopyDocLink } from './copy-link';
import s from './docs.module.css';
const START = [
  { slug: 'getting-started', label: 'Start here', title: 'Your first session', detail: 'Go from one problem or source to a useful note and review.' },
  { slug: 'panes-and-layouts', label: 'Make it yours', title: 'Arrange your workspace', detail: 'Keep the material, code, notes, and tools you need in view.' },
];
export async function DocsArticle({ slug }: { slug: string }) {
  const doc = await loadDoc(slug); if (!doc) notFound();
  const position = DOC_PAGES.findIndex(page => page.slug === doc.slug), previous = DOC_PAGES[position - 1], next = DOC_PAGES[position + 1];
  return <div className={s.articleLayout}>
    <article className={s.article} data-doc-article={doc.slug}>
      <nav aria-label="Documentation breadcrumb" className={s.breadcrumb}><Link href="/docs">Documentation</Link><span aria-hidden="true">/</span><span>{doc.group}</span></nav>
      <div className={s.articleMeta}><span>{doc.minutes} min read</span><CopyDocLink /></div>
      <header className={s.articleHeader}><h1>{doc.title}</h1><p>{doc.description}</p></header>
      {doc.slug === 'overview' && <div className={s.startGrid}>{START.map(item => <Link key={item.slug} href={docHref(item.slug)} className={s.startCard}><span>{item.label}</span><strong>{item.title} <i aria-hidden="true">↗</i></strong><p>{item.detail}</p></Link>)}</div>}
      <div className={s.mobileOutline}><details><summary>On this page</summary><nav aria-label="Article outline">{doc.headings.map(heading => <a key={heading.id} href={`#${heading.id}`}>{heading.title}</a>)}</nav></details></div>
      <div className={s.markdown}><Markdown remarkPlugins={[remarkGfm, remarkDocsHeadings]} components={{
        a: ({ href, children }) => href?.startsWith('/') && !href.startsWith('//') ? <Link href={href}>{children}</Link> : <a href={href} target={href?.startsWith('#') ? undefined : '_blank'} rel={href?.startsWith('#') ? undefined : 'noopener noreferrer'}>{children}</a>,
        h2: ({ id, children }) => <h2 id={id}><a className={s.headingLink} href={`#${id}`}>{children}<span aria-hidden="true">#</span></a></h2>,
        h3: ({ id, children }) => <h3 id={id}><a className={s.headingLink} href={`#${id}`}>{children}<span aria-hidden="true">#</span></a></h3>,
        table: ({ children }) => <div className={s.tableWrap}><table>{children}</table></div>,
      }}>{doc.content}</Markdown></div>
      <footer className={s.articleFooter}><p>Need a hand? <Link href="/docs/troubleshooting">Read troubleshooting & FAQ</Link>.</p><nav className={s.pagination} aria-label="Previous and next guides">{previous ? <Link href={docHref(previous.slug)}><span>← Previous</span><strong>{previous.title}</strong></Link> : <span />}{next && <Link href={docHref(next.slug)}><span>Next →</span><strong>{next.title}</strong></Link>}</nav></footer>
    </article>
    <aside className={s.outline} aria-label="On this page"><p>On this page</p><nav>{doc.headings.map(heading => <a key={heading.id} href={`#${heading.id}`} data-depth={heading.depth}>{heading.title}</a>)}</nav><div className={s.outlineHelp}><span>Reading about a feature?</span><Link href="/docs/getting-started">Try your first session →</Link></div></aside>
  </div>;
}

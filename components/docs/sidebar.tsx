'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DOC_GROUPS, docHref, type DocSearchPage } from '@/lib/docs-catalog';
import { searchDocs } from '@/lib/docs-search';
import s from './docs.module.css';
export function DocsSidebar({ pages }: { pages: DocSearchPage[] }) {
  const pathname = usePathname(), [query, setQuery] = useState(''), [open, setOpen] = useState(false);
  const searching = !!query.trim(), results = useMemo(() => searchDocs(pages, query), [pages, query]);
  const choose = () => { setQuery(''); setOpen(false); };
  return <aside className={s.sidebar} aria-label="Documentation navigation" data-open={open}>
    <Link href="/docs" className={s.brand} onClick={choose}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15" /></svg><span>LeetAnki <strong>Docs</strong></span></Link>
    <div className={s.sidebarIntro}><span>User guide</span><button type="button" className={s.menuToggle} aria-expanded={open} aria-controls="docs-guide-menu" onClick={() => { setQuery(''); setOpen(value => !value); }}>{open ? 'Hide guides' : 'Browse guides'} <span aria-hidden="true">⌄</span></button></div>
    <div className={s.searchBox}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" /></svg><input type="search" aria-label="Search documentation" placeholder="Search documentation…" maxLength={160} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') setQuery(''); }} /></div>
    {searching ? <div className={s.searchResults} aria-label="Documentation search results"><p className={s.resultCount} role="status">{results.length ? `${results.length} guide${results.length === 1 ? '' : 's'} found` : 'No guides found'}</p>{results.length ? results.map(result => <Link key={result.href} href={result.href} onClick={choose} className={s.result}><span className={s.resultGroup}>{result.group}</span><strong>{result.title}</strong>{result.section && <span className={s.resultSection}>{result.section}</span>}<span className={s.snippet}>{result.snippet}</span></Link>) : <p className={s.emptySearch}>Try a feature or task, such as “delete note”, “Google Sheets”, “backup”, or “Herdr”.</p>}<button type="button" className={s.clearSearch} onClick={() => setQuery('')}>Clear search</button></div> : <nav id="docs-guide-menu" className={s.guideNav} aria-label="User guides">{DOC_GROUPS.map(group => <div key={group} className={s.navGroup}><h2>{group}</h2>{pages.filter(page => page.group === group).map(page => <Link key={page.slug} href={docHref(page.slug)} onClick={choose} aria-current={pathname === docHref(page.slug) ? 'page' : undefined} className={s.navLink}>{page.title}</Link>)}</div>)}</nav>}
    <p className={s.sidebarFoot}>Guides for the web and desktop app.<br />Desktop-only features are labeled.</p>
  </aside>;
}

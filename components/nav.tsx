'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { logout } from '@/app/auth-actions';
import { HistoryControls } from './history-controls';
import { GlobalSearch } from './global-search';
import { PageWidthControl } from './page-width';
import { cn } from '@/lib/cn';

const PRIMARY = [
  { href: '/', label: 'Today', icon: 'grid' },
  { href: '/problems', label: 'Practice', icon: 'list' },
  { href: '/board', label: 'Board', icon: 'board' },
  { href: '/focus', label: 'Focus', icon: 'focus' },
  { href: '/study', label: 'Study', icon: 'book' },
  { href: '/notes', label: 'Notes', icon: 'note' },
  { href: '/cards', label: 'Cards', icon: 'list' },
] as const;
const SECONDARY = [
  { href: '/docs', label: 'Docs', icon: 'docs', description: 'Guides, workflows, and troubleshooting' },
  { href: '/journal', label: 'Journal', icon: 'journal', description: 'Daily entries and reflections' },
  { href: '/analytics', label: 'Analytics', icon: 'chart', description: 'Progress and study patterns' },
  { href: '/settings', label: 'Settings', icon: 'sliders', description: 'Preferences, AI, and backups' },
] as const;

type IconName = (typeof PRIMARY)[number]['icon'] | (typeof SECONDARY)[number]['icon'] | 'more';

const ICON_PATHS: Record<IconName, React.ReactNode> = {
  board: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16M5 8h2M11 8h2M17 8h2" /></>,
  focus: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2" /></>,
  docs: <><path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v15" /></>,
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  book: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" />
      <path d="M20 17v5H6.5a2.5 2.5 0 0 1 0-5" />
    </>
  ),
  note: <><path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9Z" /><path d="m14 3 7 7h-7V3M7 13h10M7 17h6" /></>,
  journal: <><rect x="5" y="3" width="15" height="18" rx="2" /><path d="M9 3v18M3 7h4M3 12h4M3 17h4M12 8h5M12 12h5" /></>,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  chart: <path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3" />,
  sliders: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="7" cy="17" r="2" />
    </>
  ),
};

function TabIcon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

function isActive(pathname: string, href: string) {
  if (href === '/problems' && (pathname === '/system-design' || pathname === '/review' || pathname === '/behavioral' || pathname.startsWith('/behavioral/'))) return true;
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function Nav({ gateOn }: { gateOn: boolean }) {
  const pathname = usePathname();
  if (pathname === '/capture') return null;
  return (
    <header data-app-nav className="border-b border-panel-border bg-[#0e1117]">
      <nav aria-label="Primary" className="flex w-full items-center gap-2 px-4 py-3 text-sm md:px-6 lg:gap-4">
        <HistoryControls />
        <Link href="/" className="shrink-0 text-base font-semibold tracking-tight text-white">
          leet<span className="text-accent">anki</span>
        </Link>
        <div className="hidden min-w-0 items-center gap-1 md:flex">
          {PRIMARY.map((link) => {
            const active = isActive(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-md px-1.5 py-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent lg:px-3',
                  active
                    ? 'bg-white/10 text-white'
                    : 'text-muted hover:bg-white/5 hover:text-slate-200',
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </div>
        <div className="ml-auto hidden items-center gap-1 border-l border-panel-border pl-1 md:flex lg:pl-3">
          {SECONDARY.map((link) => <Link key={link.href} href={link.href} title={link.label} aria-current={isActive(pathname, link.href) ? 'page' : undefined} className={cn('flex items-center gap-2 rounded-md p-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent 2xl:px-3', isActive(pathname, link.href) ? 'bg-white/10 text-white' : 'text-muted hover:bg-white/5 hover:text-slate-200')}><TabIcon name={link.icon} /><span className="sr-only 2xl:not-sr-only">{link.label}</span></Link>)}
        </div>
        {pathname !== '/login' && <><PageWidthControl pathname={pathname} /><GlobalSearch /></>}
        {gateOn && (
          <form action={logout} className="ml-auto shrink-0 md:ml-2">
            <button
              type="submit"
              className="cursor-pointer text-xs text-muted hover:text-slate-200"
            >
              Log out
            </button>
          </form>
        )}
      </nav>
    </header>
  );
}

export function TabBar() {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const secondaryActive = SECONDARY.some((link) => isActive(pathname, link.href));
  useEffect(() => { dialog.current?.close(); }, [pathname]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');
    const closeOnDesktop = () => { if (desktop.matches) dialog.current?.close(); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  if (pathname === '/capture') return null;
  return (
    <nav data-app-nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-panel-border bg-[#0e1117]/95 backdrop-blur md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Primary"
    >
      <div className="grid grid-cols-8">
        {PRIMARY.map((link) => {
          const active = isActive(pathname, link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
                active ? 'text-accent' : 'text-muted',
              )}
            >
              <TabIcon name={link.icon} />
              {link.label}
            </Link>
          );
        })}
        <button type="button" aria-label="More navigation" aria-haspopup="dialog" aria-controls="more-navigation" aria-expanded={open} onClick={(event) => { event.currentTarget.focus(); dialog.current?.showModal(); setOpen(true); }} className={cn('flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent', open || secondaryActive ? 'text-accent' : 'text-muted')}><TabIcon name="more" />More</button>
      </div>
      <dialog id="more-navigation" ref={dialog} aria-labelledby="more-navigation-title" onClose={() => setOpen(false)} onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const items = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }} className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[80dvh] w-full max-w-none rounded-t-2xl border border-panel-border bg-panel p-0 text-slate-200 shadow-2xl backdrop:bg-black/70">
        <div className="p-5" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
          <div className="mb-4 flex items-center justify-between"><h2 id="more-navigation-title" className="font-semibold text-white">More</h2><button type="button" onClick={() => dialog.current?.close()} aria-label="Close navigation" className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-xl text-muted hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-accent">×</button></div>
          <div className="space-y-1">{SECONDARY.map((link) => <Link key={link.href} href={link.href} onClick={() => dialog.current?.close()} aria-current={isActive(pathname, link.href) ? 'page' : undefined} className={cn('flex min-h-16 items-center gap-4 rounded-xl px-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-accent', isActive(pathname, link.href) ? 'bg-accent/10 text-accent' : 'text-slate-200 hover:bg-white/5')}><TabIcon name={link.icon} /><span><span className="block text-sm font-medium">{link.label}</span><span className="mt-0.5 block text-xs text-muted">{link.description}</span></span></Link>)}</div>
        </div>
      </dialog>
    </nav>
  );
}

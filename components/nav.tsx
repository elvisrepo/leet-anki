'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { logout } from '@/app/actions';
import { cn } from '@/lib/cn';

const LINKS = [
  { href: '/', label: 'Dashboard', icon: 'grid' },
  { href: '/study', label: 'Study', icon: 'book' },
  { href: '/journal', label: 'Journal', icon: 'book' },
  { href: '/notes', label: 'Notes', icon: 'book' },
  { href: '/problems', label: 'Problems', icon: 'list' },
  { href: '/review', label: 'Review', icon: 'rotate' },
  { href: '/interview', label: 'Interview', icon: 'timer' },
  { href: '/analytics', label: 'Analytics', icon: 'chart' },
  { href: '/settings', label: 'Settings', icon: 'sliders' },
] as const;

type IconName = (typeof LINKS)[number]['icon'];

const ICON_PATHS: Record<IconName, React.ReactNode> = {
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
  rotate: <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" />,
  timer: (
    <>
      <path d="M10 2h4" />
      <circle cx="12" cy="14" r="8" />
      <path d="M12 10v4l2.5 2.5" />
    </>
  ),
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
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export function Nav({ gateOn }: { gateOn: boolean }) {
  const pathname = usePathname();
  return (
    <header className="border-b border-panel-border bg-[#0e1117]">
      <nav className="flex w-full items-center gap-6 px-4 py-3 text-sm md:px-6">
        <Link href="/" className="shrink-0 text-base font-semibold tracking-tight text-white">
          leet<span className="text-accent">anki</span>
        </Link>
        <div className="hidden min-w-0 items-center gap-1 overflow-x-auto md:flex">
          {LINKS.map((link) => {
            const active = isActive(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'rounded-md px-3 py-1.5 transition-colors',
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
        {gateOn && (
          <form action={logout} className="ml-auto">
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
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-panel-border bg-[#0e1117]/95 backdrop-blur md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Primary"
    >
      <div className="flex overflow-x-auto">
        {LINKS.map((link) => {
          const active = isActive(pathname, link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                'flex min-w-[58px] flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors',
                active ? 'text-accent' : 'text-muted',
              )}
            >
              <TabIcon name={link.icon} />
              {link.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

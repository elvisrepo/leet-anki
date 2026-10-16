'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { logout } from '@/app/actions';
import { cn } from '@/lib/cn';

const LINKS = [
  { href: '/', label: 'Dashboard' },
  { href: '/problems', label: 'Problems' },
  { href: '/review', label: 'Review' },
  { href: '/analytics', label: 'Analytics' },
  { href: '/settings', label: 'Settings' },
] as const;

export function Nav({ gateOn }: { gateOn: boolean }) {
  const pathname = usePathname();
  return (
    <header className="border-b border-panel-border bg-[#0e1117]">
      <nav className="mx-auto flex w-full max-w-7xl items-center gap-6 px-6 py-3 text-sm">
        <Link href="/" className="text-base font-semibold tracking-tight text-white">
          leet<span className="text-accent">anki</span>
        </Link>
        <div className="flex items-center gap-1">
          {LINKS.map((link) => {
            const active = link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);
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

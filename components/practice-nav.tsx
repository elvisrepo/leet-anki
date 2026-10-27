import Link from 'next/link';
import { cn } from '@/lib/cn';

export function PracticeNav({ active }: { active: 'coding' | 'design' | 'behavioral' | 'review' }) {
  return <nav aria-label="Practice sections" className="flex flex-wrap gap-1 rounded-xl border border-panel-border bg-panel p-1">
    {[
      { id: 'coding', href: '/problems', label: 'Coding' },
      { id: 'design', href: '/system-design', label: 'System Design' },
      { id: 'behavioral', href: '/behavioral', label: 'Behavioral' },
      { id: 'review', href: '/review', label: 'Review' },
    ].map((item) => <Link key={item.id} href={item.href} aria-current={active === item.id ? 'page' : undefined} className={cn('flex min-h-10 items-center rounded-lg px-4 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent', active === item.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-white/5 hover:text-slate-200')}>{item.label}</Link>)}
  </nav>;
}

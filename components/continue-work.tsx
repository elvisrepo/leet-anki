import Link from 'next/link';
import type { RecentWorkItem } from '@/lib/recent-work';

export function ContinueWork({ items }: { items: RecentWorkItem[] }) {
  if (!items.length) return null;
  return <section aria-labelledby="continue-work-title" className="mb-5 rounded-xl border border-panel-border bg-panel px-4 py-3">
    <h2 id="continue-work-title" className="mb-2 text-xs font-medium text-muted">Continue where you left off</h2>
    <div className="grid gap-2 sm:grid-cols-3">
      {items.map((item) => <Link key={item.kind} href={item.href} prefetch={false} className="group flex min-w-0 items-center gap-3 rounded-lg border border-transparent px-2.5 py-2 transition-colors hover:border-accent/30 hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="min-w-0 flex-1"><span className="block text-[10px] font-medium uppercase tracking-wider text-accent">{item.label}</span><span className="mt-0.5 block truncate text-sm font-medium text-white" title={item.title}>{item.title}</span><span className="mt-0.5 block truncate text-[11px] text-muted">{item.detail}</span></span>
        <span aria-hidden="true" className="text-muted group-hover:text-accent">→</span>
      </Link>)}
    </div>
  </section>;
}

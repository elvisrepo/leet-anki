import Link from 'next/link';
export default function NotFound() {
  return <section className="mx-auto flex min-h-[60dvh] max-w-xl flex-col justify-center gap-5" aria-labelledby="not-found-title">
    <p className="text-sm font-medium text-accent">404 · Page not found</p>
    <h1 id="not-found-title" className="text-3xl font-semibold text-white">This page isn’t available</h1>
    <p className="text-sm leading-relaxed text-muted">The link may be out of date, or the item may have been deleted. Choose a workspace to keep going.</p>
    <div className="flex flex-wrap gap-3"><Link href="/" className="rounded-lg bg-accent-strong px-4 py-2 text-sm font-medium text-white">Go to Today</Link><Link href="/problems" className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200">Practice</Link><Link href="/study" className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200">Study</Link></div>
    <p className="text-xs text-muted">Use Search in the navigation to find a problem, note, or study material.</p>
  </section>;
}

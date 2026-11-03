'use client';
import Link from 'next/link';
import { Button } from '@/components/ui';
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <section className="mx-auto flex min-h-[60dvh] max-w-xl flex-col justify-center gap-5" aria-labelledby="error-title">
    <div role="alert" className="space-y-3"><h1 id="error-title" className="text-3xl font-semibold text-white">We couldn’t load this page</h1><p className="text-sm leading-relaxed text-muted">Try again, or return to Today and reopen the workspace.</p></div>
    <div className="flex flex-wrap items-center gap-3"><Button onClick={() => retry()}>Try again</Button><Link href="/" className="rounded-lg border border-panel-border px-4 py-2 text-sm text-slate-200">Go to Today</Link></div>
  </section>;
}

export default function Loading() {
  return <div className="mx-auto w-full max-w-6xl space-y-6" role="status" aria-label="Loading workspace">
    <p className="text-sm text-muted">Loading your workspace…</p>
    <div aria-hidden="true" className="space-y-5"><div className="h-8 w-48 rounded-lg bg-panel" /><div className="grid gap-4 sm:grid-cols-2"><div className="h-48 rounded-xl border border-panel-border bg-panel" /><div className="h-48 rounded-xl border border-panel-border bg-panel" /></div></div>
  </div>;
}

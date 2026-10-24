export const metadata = { title: 'Journal' };
export default function JournalPage() {
  return <div className="flex min-h-[55dvh] flex-col items-center justify-center px-5 text-center"><span className="mb-4 text-3xl text-accent" aria-hidden="true">✎</span><h2 className="text-lg font-semibold text-slate-100">A place for what you learn</h2><p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">Open an entry from the timeline, or start a new one. Use tags to bring recurring ideas together.</p></div>;
}

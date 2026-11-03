'use client';
import type { Outcome } from '@/lib/db/schema';
import { cn } from '@/lib/cn';
export const OUTCOME_META: { outcome: Outcome; label: string; hint: string; className: string }[] = [
  { outcome: 'independent', label: 'Solved it', hint: 'No hints, from scratch', className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' },
  { outcome: 'hints', label: 'With hints', hint: 'Needed a nudge', className: 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20' },
  { outcome: 'solution', label: 'Saw solution', hint: 'Could not get there', className: 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20' },
  { outcome: 'fail', label: 'Failed review', hint: 'Blanked on a repeat', className: 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20' },
];
export function OutcomeButtons({ pending, onRate }: { pending: boolean; onRate(outcome: Outcome): void }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Attempt outcome">
    {OUTCOME_META.map((meta, index) => <button key={meta.outcome} type="button" disabled={pending} onClick={() => onRate(meta.outcome)} className={cn('cursor-pointer rounded-lg border px-3 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50', meta.className)}>
      <span className="block text-sm font-semibold">{meta.label}<span className="ml-1.5 hidden rounded bg-black/20 px-1 text-xs font-normal sm:inline" aria-hidden="true">{index + 1}</span></span>
      <span className="block text-xs">{meta.hint}</span>
    </button>)}
  </div>;
}

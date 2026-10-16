import { cn } from '@/lib/cn';

function Pill({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function DifficultyBadge({ difficulty }: { difficulty: 'easy' | 'medium' | 'hard' }) {
  const styles = {
    easy: 'bg-emerald-500/15 text-emerald-400',
    medium: 'bg-amber-500/15 text-amber-400',
    hard: 'bg-rose-500/15 text-rose-400',
  } as const;
  const labels = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
  return <Pill className={styles[difficulty]}>{labels[difficulty]}</Pill>;
}

export function StatusBadge({ status }: { status: 'not_started' | 'attempted' | 'solved' | 'mastered' }) {
  const styles = {
    not_started: 'bg-slate-500/15 text-slate-400',
    attempted: 'bg-amber-500/15 text-amber-400',
    solved: 'bg-sky-500/15 text-sky-400',
    mastered: 'bg-emerald-500/15 text-emerald-400',
  } as const;
  const labels = {
    not_started: 'Not started',
    attempted: 'Attempted',
    solved: 'Solved',
    mastered: 'Mastered',
  } as const;
  return <Pill className={styles[status]}>{labels[status]}</Pill>;
}

export function OutcomeBadge({ outcome }: { outcome: 'independent' | 'hints' | 'solution' | 'fail' }) {
  const styles = {
    independent: 'bg-emerald-500/15 text-emerald-400',
    hints: 'bg-amber-500/15 text-amber-400',
    solution: 'bg-rose-500/15 text-rose-400',
    fail: 'bg-red-500/20 text-red-400',
  } as const;
  const labels = {
    independent: 'Independent',
    hints: 'With hints',
    solution: 'Needed solution',
    fail: 'Failed review',
  } as const;
  return <Pill className={styles[outcome]}>{labels[outcome]}</Pill>;
}

export function PremiumBadge() {
  return <Pill className="bg-yellow-500/15 text-yellow-400">Premium</Pill>;
}

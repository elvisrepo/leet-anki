'use client';

import { useEffect, useState } from 'react';
import { formatCountdown } from '@/lib/dates';

export function Countdown({ initialMs, label }: { initialMs: number; label: string }) {
  const [ms, setMs] = useState(initialMs);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setMs(Math.max(0, initialMs - (Date.now() - startedAt)));
    }, 1000);
    return () => clearInterval(timer);
  }, [initialMs]);

  return (
    <div className="text-right">
      <div className="font-mono text-lg font-semibold text-slate-100 tabular-nums">
        {formatCountdown(ms)}
      </div>
      <div className="text-xs text-muted">{label}</div>
    </div>
  );
}

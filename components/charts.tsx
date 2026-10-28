import type { BacklogPoint, SolvedPoint, WeekBucket } from '@/lib/analytics';

const W = 600;
const H = 200;
const PAD = 12;

function grid(max: number) {
  const y = (v: number) => H - PAD - (v / max) * (H - 2 * PAD);
  return [0.25, 0.5, 0.75].map((f) => ({ y: y(max * f), label: Math.round(max * f) }));
}

function axisLabels(first: string, last: string) {
  return (
    <div className="mt-1 flex justify-between text-[10px] text-muted">
      <span>{first}</span>
      <span>{last}</span>
    </div>
  );
}

export function PatternMasteryBars({
  items,
}: {
  items: { tag: string; score: number; mastered: number; total: number }[];
}) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-muted">No pattern tags seeded.</p>;
  }
  return (
    <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {items.map((item) => {
        const pct = Math.round(item.score * 100);
        const color = item.score >= 0.67 ? 'bg-emerald-500' : item.score >= 0.34 ? 'bg-amber-500' : 'bg-rose-500';
        return (
          <div key={item.tag}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate text-slate-200">{item.tag}</span>
              <span className="text-muted tabular-nums">
                {pct}% · {item.mastered}/{item.total}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SolvedChart({ points }: { points: SolvedPoint[] }) {
  const max = Math.max(1, ...points.map((p) => p.total));
  const x = (i: number) => PAD + (i / Math.max(1, points.length - 1)) * (W - 2 * PAD);
  const y = (v: number) => H - PAD - (v / max) * (H - 2 * PAD);

  function layer(top: number[], bottom: number[], fill: string, stroke: string) {
    const forward = top
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .join(' ');
    const backward = bottom
      .map((v, i) => ({ v, i }))
      .reverse()
      .map(({ v, i }) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`)
      .join(' ');
    return { d: `${forward} ${backward} Z`, forward, fill, stroke };
  }

  const zero = points.map(() => 0);
  const easyTop = points.map((p) => p.easy);
  const medTop = points.map((p) => p.easy + p.medium);
  const allTop = points.map((p) => p.total);

  const layers = [
    layer(easyTop, zero, 'rgba(16,185,129,0.22)', '#10b981'),
    layer(medTop, easyTop, 'rgba(245,158,11,0.22)', '#f59e0b'),
    layer(allTop, medTop, 'rgba(244,63,94,0.22)', '#f43f5e'),
  ];

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" role="img" aria-label="Cumulative independently solved problems">
        {grid(max).map((g) => (
          <g key={g.y}>
            <line x1={PAD} x2={W - PAD} y1={g.y} y2={g.y} stroke="#232a39" strokeWidth="1" />
            <text x={W - PAD} y={g.y - 3} textAnchor="end" fill="#8b93a7" fontSize="9">
              {g.label}
            </text>
          </g>
        ))}
        {layers.map((l) => (
          <g key={l.stroke}>
            <path d={l.d} fill={l.fill} />
            <path d={l.forward} fill="none" stroke={l.stroke} strokeWidth="1.5" />
          </g>
        ))}
        <text x={PAD} y={y(max) + 12} fill="#8b93a7" fontSize="10">
          {max}
        </text>
      </svg>
      {axisLabels(points[0]?.date ?? '', points.at(-1)?.date ?? '')}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-emerald-500" /> Easy
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-amber-500" /> Medium
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-rose-500" /> Hard
        </span>
      </div>
    </div>
  );
}

export function ReviewsChart({ weeks }: { weeks: WeekBucket[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.count));
  const gap = 6;
  const bw = (W - 2 * PAD - gap * (weeks.length - 1)) / weeks.length;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" role="img" aria-label="Attempts per week">
        {grid(max).map((g) => (
          <line key={g.y} x1={PAD} x2={W - PAD} y1={g.y} y2={g.y} stroke="#232a39" strokeWidth="1" />
        ))}
        {weeks.map((w, i) => {
          const h = Math.max(w.count > 0 ? 3 : 0, (w.count / max) * (H - 2 * PAD));
          const bx = PAD + i * (bw + gap);
          return (
            <rect
              key={w.weekStart}
              x={bx}
              y={H - PAD - h}
              width={bw}
              height={h}
              rx="2"
              fill="#8b7cf7"
              opacity={w.count > 0 ? 0.85 : 0.12}
            >
              <title>{`${w.label}: ${w.count} attempt${w.count === 1 ? '' : 's'}`}</title>
            </rect>
          );
        })}
      </svg>
      {axisLabels(weeks[0]?.label ?? '', weeks.at(-1)?.label ?? '')}
      <p className="mt-2 text-[10px] text-muted">Last {weeks.length} weeks (hover a bar for the count)</p>
    </div>
  );
}

export function BacklogChart({ points }: { points: BacklogPoint[] }) {
  const max = Math.max(1, ...points.map((p) => p.count));
  const x = (i: number) => PAD + (i / Math.max(1, points.length - 1)) * (W - 2 * PAD);
  const y = (v: number) => H - PAD - (v / max) * (H - 2 * PAD);

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.count).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${H - PAD} L${x(0).toFixed(1)},${H - PAD} Z`;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" role="img" aria-label="Overdue backlog trend">
        {grid(max).map((g) => (
          <line key={g.y} x1={PAD} x2={W - PAD} y1={g.y} y2={g.y} stroke="#232a39" strokeWidth="1" />
        ))}
        <path d={area} fill="rgba(139,124,247,0.18)" />
        <path d={line} fill="none" stroke="#8b7cf7" strokeWidth="1.5" />
        {points.map((p, i) => (
          <circle key={p.date} cx={x(i)} cy={y(p.count)} r="6" fill="transparent">
            <title>{`${p.date}: ${p.count} overdue`}</title>
          </circle>
        ))}
      </svg>
      {axisLabels(points[0]?.date ?? '', points.at(-1)?.date ?? '')}
      <p className="mt-2 text-[10px] text-muted">
        Problems past their due date, day by day (hover for exact counts)
      </p>
    </div>
  );
}

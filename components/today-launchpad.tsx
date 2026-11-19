import Link from 'next/link';
import type { RecentWorkItem } from '@/lib/recent-work';

interface TodayLaunchpadProps {
  recentWork: RecentWorkItem[];
  dueProblems: number;
  readyCards: number;
  nextFocusTask?: string;
}

const focusStyle = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function TodayLaunchpad({ recentWork, dueProblems, readyCards, nextFocusTask }: TodayLaunchpadProps) {
  const [resume, ...otherWork] = recentWork;
  const reviews = [
    { title: 'Problem reviews', detail: `${dueProblems} due`, href: '/review', ready: dueProblems > 0 },
    { title: 'Recall cards', detail: `${readyCards} ready now`, href: '/cards?view=study', ready: readyCards > 0 },
  ];

  return (
    <section aria-labelledby="today-title" className="space-y-4">
      <h1 id="today-title" className="page-title">Today</h1>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section aria-labelledby="today-resume-title" className="min-w-0 rounded-xl border border-panel-border bg-panel p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-48">
              <h2 id="today-resume-title" className="text-xs font-medium text-muted">{resume ? 'Continue where you left off' : 'Get started'}</h2>
              <p className="mt-1.5 break-words text-lg font-semibold text-white">{resume?.title ?? 'Pick a practice problem'}</p>
              {resume && <p className="mt-0.5 text-sm text-muted">{resume.kind === 'practice' ? resume.detail : `${resume.label} · ${resume.detail}`}</p>}
            </div>
            <Link href={resume?.href ?? '/problems'} prefetch={false}
              aria-label={resume ? `Resume ${resume.title}` : undefined}
              className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-accent-strong px-4 text-sm font-semibold text-white hover:bg-[#5c4dd7] ${focusStyle}`}>
              {resume ? 'Resume' : 'Browse problems'} <span aria-hidden="true">→</span>
            </Link>
          </div>
          {otherWork.length > 0 && (
            <ul className="mt-4 grid gap-1.5 border-t border-panel-border pt-3 sm:grid-cols-2">
              {otherWork.map(item => (
                <li key={item.kind} className="min-w-0">
                  <Link href={item.href} prefetch={false} className={`group flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm hover:bg-white/5 ${focusStyle}`}>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-muted">{item.label} · {item.detail}</span>
                      <span className="block truncate font-medium text-slate-200" title={item.title}>{item.title}</span>
                    </span>
                    <span aria-hidden="true" className="shrink-0 text-muted group-hover:text-accent">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="today-reviews-title" className="min-w-0 rounded-xl border border-panel-border bg-panel p-4 sm:p-5">
          <h2 id="today-reviews-title" className="text-sm font-semibold text-white">Reviews</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {reviews.map(review => (
              <Link key={review.href} href={review.href} prefetch={false}
                className={`group min-w-0 rounded-lg border px-3 py-2 hover:border-accent/70 ${review.ready ? 'border-accent/35 bg-accent/10' : 'border-panel-border bg-background/50'} ${focusStyle}`}>
                <span className="block text-xs font-medium text-slate-200">{review.title}</span>
                <span className="mt-1 flex flex-wrap items-center justify-between gap-x-1 text-sm font-semibold text-white">
                  {review.detail} <span aria-hidden="true" className="text-muted group-hover:text-accent">→</span>
                </span>
              </Link>
            ))}
          </div>
          {nextFocusTask && (
            <Link href="/focus" prefetch={false} className={`group mt-3 flex min-h-10 items-center gap-2 rounded-lg border-t border-panel-border px-2 pt-2 hover:bg-white/5 ${focusStyle}`}>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted">Next planned task</span>
                <span className="block truncate text-sm font-medium text-slate-200" title={nextFocusTask}>{nextFocusTask}</span>
              </span>
              <span aria-hidden="true" className="shrink-0 text-muted group-hover:text-accent">→</span>
            </Link>
          )}
        </section>
      </div>
    </section>
  );
}

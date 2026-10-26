'use client';

import type { InsightResult, InsightEvidence } from '@/lib/ai-insights/contracts';
import { CRITERION_STATUSES, LEGACY_RUBRIC_VERSION, REVIEW_DIMENSIONS, REVIEW_RUBRIC_URL, RUBRIC_ASSESSMENTS, RUBRIC_CRITERIA, SCORE_BANDS, rubricScoreTotal } from '@/lib/ai-insights/rubric';

type Rubric = NonNullable<InsightResult['rubric']>;
const button = 'rounded border border-panel-border px-2 py-1 text-[11px] text-accent hover:border-accent';
function Evidence({ references, onJump }: { references: InsightEvidence[]; onJump: (ref: InsightEvidence) => void }) {
  return <div className="flex flex-wrap gap-2">{references.map((ref, index) => <button key={index} type="button" className={button} onClick={() => onJump(ref)}>{ref.startLine !== null ? `Lines ${ref.startLine}–${ref.endLine}` : ref.elementIds.length ? 'Sketch evidence' : ref.cropId}</button>)}</div>;
}
function Score({ value }: { value: number | null }) {
  return <span className={value === null ? 'text-muted' : value >= 3 ? 'text-emerald-300' : 'text-amber-300'}>{value === null ? 'Not assessable' : `${value}/4 · ${SCORE_BANDS[value as keyof typeof SCORE_BANDS]}`}</span>;
}

export function InsightRubricReview({ rubric, onJump }: { rubric: Rubric; onJump: (ref: InsightEvidence) => void }) {
  if (rubric.version === LEGACY_RUBRIC_VERSION) return <section aria-label="Interview rubric review" className="space-y-3"><h3 className="font-semibold">Earlier qualitative rubric review</h3><p className="text-xs text-muted">This saved version has no scores. Generate a new review explicitly for detailed scoring.</p>{REVIEW_DIMENSIONS.map(({ key, title }) => <article key={key} className="space-y-2 rounded-lg border border-panel-border p-3"><h4 className="font-medium">{title} · {RUBRIC_ASSESSMENTS[rubric[key].assessment]}</h4><p className="whitespace-pre-wrap text-sm text-slate-300">{rubric[key].explanation}</p><Evidence references={rubric[key].evidence} onJump={onJump} /></article>)}</section>;
  const totals = rubricScoreTotal(rubric);
  return <section aria-label="Interview rubric review" className="space-y-5">
    <div><h3 className="text-lg font-semibold">Coding interview scorecard</h3><p className="mt-1 text-xs leading-relaxed text-muted">Practice evaluation using the full <a className="text-accent underline" href={REVIEW_RUBRIC_URL} target="_blank" rel="noreferrer">Tech Interview Handbook rubric</a>. Scores reflect saved code, comments and sketch. Unobserved interview behavior is identified below.</p></div>
    <section aria-label="Overall interview rating" className="space-y-3 rounded-xl border border-accent/40 bg-accent/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h4 className="text-lg font-semibold"><Score value={rubric.overall.score} /></h4><span className="text-xs text-muted">Confidence: {rubric.overall.confidence}</span></div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">{rubric.overall.explanation}</p>
      <p className="text-xs text-muted">{totals.assessed ? `Dimension total: ${totals.total}/${totals.maximum} · ${totals.assessed}/4 dimensions assessed` : 'No dimensions assessable'}. Overall rating is holistic, not a rounded average or automatic cutoff.</p>
      {rubric.overall.missingEvidence.length > 0 && <details><summary className="cursor-pointer text-xs text-muted">Missing evidence affecting the overall assessment</summary><ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">{rubric.overall.missingEvidence.map((item, index) => <li key={index}>{item}</li>)}</ul></details>}
    </section>
    <div className="overflow-x-auto"><table aria-label="Dimension scores" className="w-full text-left text-xs"><thead className="text-muted"><tr><th className="p-2">Dimension</th><th className="p-2">Score and band</th></tr></thead><tbody>{REVIEW_DIMENSIONS.map(({ key, title }) => <tr key={key} className="border-t border-panel-border"><th className="p-2 font-medium">{title}</th><td className="p-2"><Score value={rubric[key].score} /></td></tr>)}</tbody></table></div>
    <p className="text-[11px] text-muted">4 Strong hire · 3 Hire · 2 No hire · 1 Strong no hire. Unassessable dimensions are excluded from the total.</p>
    {REVIEW_DIMENSIONS.map(({ key, title }) => {
      const dimension = rubric[key];
      return <article key={key} aria-label={`${title} evaluation`} className="min-w-0 space-y-3 rounded-lg border border-panel-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">{title}</h4><span className="text-xs font-medium"><Score value={dimension.score} /></span></div>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{dimension.explanation}</p>
        <Evidence references={dimension.evidence} onJump={onJump} />
        {'criteria' in dimension && <details open><summary className="cursor-pointer text-xs font-semibold text-slate-200">Detailed criteria · basic and advanced signals</summary><div className="mt-3 space-y-4">{RUBRIC_CRITERIA[key].map((criterion) => {
          const assessment = dimension.criteria.find((item) => item.id === criterion.id)!;
          return <section key={criterion.id} className="space-y-1.5 border-l-2 border-panel-border pl-3"><h5 className="text-xs font-semibold">{criterion.title} <span className="font-normal text-muted">· {criterion.level}</span></h5><p className={assessment.status === 'not_met' ? 'text-xs text-amber-300' : 'text-xs text-accent'}>{CRITERION_STATUSES[assessment.status]}</p><p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">{assessment.explanation}</p><Evidence references={assessment.evidence} onJump={onJump} /></section>;
        })}</div></details>}
        <div className="rounded-lg bg-background p-3"><h5 className="mb-1 text-xs font-semibold text-white">{dimension.score === 4 ? 'Sustain and deepen this performance' : 'How to reach the next band'}</h5><p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">{dimension.nextBand}</p></div>
        {dimension.missingSignals.length > 0 && <div><h5 className="mb-1 text-xs font-medium text-muted">Unobserved signals</h5><ul className="list-disc space-y-1 pl-5 text-xs text-muted">{dimension.missingSignals.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
      </article>;
    })}
  </section>;
}

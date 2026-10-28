'use client';

import { DesignReferenceGallery } from '@/components/design-reference-gallery';
import type { DesignReferenceImage } from '@/lib/design';

export function DesignProblemPane({
  textScale = 1,
  description,
  referenceImages,
  followUpCount,
  unlocked,
}: {
  textScale?: number;
  description: string | null;
  referenceImages: DesignReferenceImage[];
  followUpCount: number;
  unlocked: boolean;
}) {
  return (
    <div style={{ zoom: textScale }} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">The prompt</p>
      {description ? (
        <div className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-slate-300">
          {description}
        </div>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-muted">
          The written prompt is not available yet. Use the follow-up probes to reconstruct the
          scope, and write your assumptions on the board.
        </p>
      )}

      <div className="mt-5 grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-panel-border bg-white/[0.02] px-2.5 py-2">
          <p className="font-mono text-sm text-slate-100">40m</p>
          <p className="mt-0.5 text-[9px] tracking-wide text-muted uppercase">Target</p>
        </div>
        <div className="rounded-lg border border-panel-border bg-white/[0.02] px-2.5 py-2">
          <p className="font-mono text-sm text-slate-100">7</p>
          <p className="mt-0.5 text-[9px] tracking-wide text-muted uppercase">Phases</p>
        </div>
        <div className="rounded-lg border border-panel-border bg-white/[0.02] px-2.5 py-2">
          <p className="font-mono text-sm text-slate-100">{followUpCount}</p>
          <p className="mt-0.5 text-[9px] tracking-wide text-muted uppercase">Probes</p>
        </div>
      </div>

      <div className="mt-5 border-t border-panel-border pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            Reference design
          </p>
          <span className="text-[9px] text-muted">{unlocked ? 'Unlocked' : 'Locked'}</span>
        </div>
        <div className="mt-2">
          <DesignReferenceGallery images={referenceImages} unlocked={unlocked} />
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-panel-border bg-white/[0.015] px-3 py-3">
        <p className="text-[10px] font-semibold tracking-wide text-muted uppercase">
          How to practice
        </p>
        <ol className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-400">
          <li>1. Scope requirements before drawing boxes.</li>
          <li>2. Put the critical path on the board, not every component.</li>
          <li>3. Say the tradeoff out loud, then move on.</li>
          <li>4. Score the four dimensions honestly before logging.</li>
        </ol>
      </div>
    </div>
  );
}

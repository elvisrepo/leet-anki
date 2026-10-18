'use client';

import Link from 'next/link';
import { DifficultyBadge, StatusBadge } from '@/components/badges';
import { parseEmbed, type EmbedBlock, type ProblemBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';

export function EmbedView({ block }: { block: EmbedBlock }) {
  const info = parseEmbed(block.url);
  if (!info) {
    return (
      <a
        href={block.url}
        target="_blank"
        rel="noreferrer"
        className="block rounded-lg border border-panel-border px-3 py-2 text-sm text-accent hover:underline"
      >
        {block.url}
      </a>
    );
  }
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg border border-panel-border">
      <iframe
        src={info.embedUrl}
        title="Embedded video"
        className="h-full w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}

export function ProblemCardView({
  block,
  card,
}: {
  block: ProblemBlock;
  card?: ProblemCard;
}) {
  if (!card) {
    return (
      <div className="rounded-lg border border-dashed border-panel-border px-3 py-2 text-sm text-muted">
        Problem #{block.problemId} (not found)
      </div>
    );
  }
  return (
    <Link href={`/problems/${card.slug}`} className="group block">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-panel-border bg-[#0b0d12] px-4 py-3 transition-colors group-hover:border-slate-500">
        <span className="font-medium text-white">{card.title}</span>
        <span className="flex items-center gap-2">
          <DifficultyBadge difficulty={card.difficulty} />
          <StatusBadge status={card.status} />
        </span>
        <span className="ml-auto text-xs text-muted group-hover:text-slate-300">Open →</span>
      </div>
    </Link>
  );
}

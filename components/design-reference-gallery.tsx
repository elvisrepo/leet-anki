'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import type { DesignReferenceImage } from '@/lib/design';

export function DesignReferenceGallery({
  images,
  unlocked,
}: {
  images: DesignReferenceImage[];
  unlocked: boolean;
}) {
  const [active, setActive] = useState<DesignReferenceImage | null>(null);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActive(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  if (images.length === 0) {
    return (
      <p className="text-xs text-muted">
        No reference diagrams for this problem yet. Add them to the seed file when available.
      </p>
    );
  }

  if (!unlocked) {
    return (
      <div className="rounded-xl border border-dashed border-panel-border bg-white/[0.02] px-4 py-5">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="5" y="10" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.7" />
            <path d="M8 10V8a4 4 0 0 1 8 0v2" stroke="currentColor" strokeWidth="1.7" />
          </svg>
          Reference designs locked
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          Log one attempt to unlock the reference architecture and read/write walkthroughs. Draw
          your own version first.
        </p>
        <div className="mt-3 flex gap-2 opacity-40" aria-hidden="true">
          <div className="h-14 flex-1 rounded-lg border border-panel-border bg-gradient-to-br from-white/[0.06] to-transparent" />
          <div className="h-14 flex-1 rounded-lg border border-panel-border bg-gradient-to-br from-white/[0.06] to-transparent" />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {images.map((image) => (
          <button
            key={image.url}
            type="button"
            title={image.label}
            onClick={() => setActive(image)}
            className="group cursor-pointer overflow-hidden rounded-xl border border-panel-border bg-[#0b0e15] text-left transition-colors hover:border-accent/60"
          >
            <Image
              src={image.url}
              alt={image.label}
              width={1400}
              height={780}
              unoptimized
              className="aspect-[16/9] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
            <span className="flex items-center justify-between gap-2 border-t border-panel-border px-3 py-2">
              <span className="truncate text-xs font-medium text-slate-200">{image.label}</span>
              <span className="text-[10px] text-muted">Open ↗</span>
            </span>
          </button>
        ))}
      </div>

      {active && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={active.label}
          onClick={() => setActive(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-panel-border bg-panel shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-panel-border px-4 py-2.5">
              <p className="truncate text-sm font-medium text-slate-100">{active.label}</p>
              <button
                type="button"
                onClick={() => setActive(null)}
                className="cursor-pointer rounded-lg border border-panel-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-slate-500 hover:text-slate-200"
              >
                Close
              </button>
            </div>
            <div className="min-h-0 overflow-auto bg-[#080b11] p-3">
              <Image
                src={active.url}
                alt={active.label}
                width={1400}
                height={780}
                unoptimized
                className="mx-auto w-full max-w-5xl rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

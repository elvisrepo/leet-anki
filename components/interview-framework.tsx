'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import {
  FRAMEWORK_SOURCE_URL,
  FRAMEWORK_STEPS,
  FRAMEWORK_TITLE,
} from '@/lib/interview-framework';

/** The existing interview checklist, sized to the workspace's left pane. */
export function InterviewFramework() {
  const [stepIndex, setStepIndex] = useState(0);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const step = FRAMEWORK_STEPS[stepIndex];
  const isLast = stepIndex === FRAMEWORK_STEPS.length - 1;

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [stepIndex]);

  return (
    <div data-testid="framework-pane" className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-panel-border px-4 py-3">
        <h2
          id="interview-framework-title"
          className="min-w-0 flex-1 text-sm leading-snug font-semibold text-white"
        >
          {FRAMEWORK_TITLE}
        </h2>
        <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10px] text-accent">
          {stepIndex + 1}/{FRAMEWORK_STEPS.length}
        </span>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <nav aria-label="Interview framework steps" className="flex shrink-0 items-center gap-1 border-b border-panel-border px-4 py-2">
          <span className="text-[10px] font-semibold tracking-wide text-muted uppercase">
            Steps
          </span>
          <div className="ml-auto flex items-center gap-1">
            {FRAMEWORK_STEPS.map((item, index) => (
              <button
                key={item.title}
                type="button"
                data-testid={`framework-dot-${index + 1}`}
                aria-label={`Go to step ${index + 1}: ${item.title}`}
                aria-current={index === stepIndex ? 'step' : undefined}
                onClick={() => setStepIndex(index)}
                className={cn(
                  'h-6 w-6 cursor-pointer rounded-md font-mono text-[10px] transition-colors',
                  index === stepIndex
                    ? 'bg-accent text-white'
                    : 'bg-panel-border text-muted hover:text-slate-200',
                )}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </nav>

        <div
          ref={contentRef}
          data-testid="framework-content"
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <article className="px-4 py-4 sm:px-5">
            <p className="text-[10px] font-semibold tracking-wide text-accent uppercase">
              Step {stepIndex + 1} of {FRAMEWORK_STEPS.length}
            </p>
            <h3
              data-testid="framework-title"
              className="mt-1 text-lg leading-snug font-semibold text-white"
            >
              {step.title}
            </h3>
            <div
              data-testid="framework-body"
              className="framework-body mt-4"
              dangerouslySetInnerHTML={{ __html: step.body }}
            />
          </article>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-panel-border px-4 py-2.5">
          <a
            data-testid="framework-source"
            href={FRAMEWORK_SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            className="truncate text-[10px] text-muted transition-colors hover:text-accent"
          >
            Tech Interview Handbook ↗
          </a>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="framework-back"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((index) => Math.max(0, index - 1))}
              className="cursor-pointer rounded-md border border-panel-border px-2.5 py-1.5 text-[11px] text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              Back
            </button>
            <button
              type="button"
              data-testid="framework-next"
              onClick={() => setStepIndex((index) => index === FRAMEWORK_STEPS.length - 1 ? 0 : index + 1)}
              className="cursor-pointer rounded-md bg-accent px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-accent/85"
            >
              {isLast ? 'Restart' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

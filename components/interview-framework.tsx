'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import {
  FRAMEWORK_SOURCE_URL,
  FRAMEWORK_STEPS,
  FRAMEWORK_TITLE,
} from '@/lib/interview-framework';

function FrameworkDialog({
  stepIndex,
  onSelectStep,
  onClose,
  onNext,
  onBack,
}: {
  stepIndex: number;
  onSelectStep: (index: number) => void;
  onClose: () => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const step = FRAMEWORK_STEPS[stepIndex];
  const isLast = stepIndex === FRAMEWORK_STEPS.length - 1;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [stepIndex]);

  const trapFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (document.activeElement === dialogRef.current) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        data-testid="framework-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="interview-framework-title"
        tabIndex={-1}
        onKeyDown={trapFocus}
        className="flex h-[min(780px,92dvh)] w-full max-w-[1040px] flex-col overflow-hidden rounded-xl border border-panel-border bg-panel shadow-2xl outline-none"
      >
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
          <button
            type="button"
            data-testid="framework-close"
            aria-label="Close interview framework"
            onClick={onClose}
            className="shrink-0 cursor-pointer rounded-md px-2 py-0.5 text-xl leading-none text-muted transition-colors hover:text-slate-200"
          >
            ×
          </button>
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav
            aria-label="Interview framework steps"
            className="hidden min-h-0 overflow-y-auto border-r border-panel-border p-2 lg:block"
          >
            {FRAMEWORK_STEPS.map((item, index) => (
              <button
                key={item.title}
                type="button"
                data-testid={`framework-nav-${index + 1}`}
                aria-current={index === stepIndex ? 'step' : undefined}
                onClick={() => onSelectStep(index)}
                className={cn(
                  'mb-1 flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                  index === stepIndex
                    ? 'bg-accent/10 text-white'
                    : 'text-muted hover:bg-white/5 hover:text-slate-200',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px]',
                    index === stepIndex
                      ? 'bg-accent/20 text-accent'
                      : 'bg-panel-border text-muted',
                  )}
                >
                  {index + 1}
                </span>
                <span className="min-w-0 text-[11px] leading-snug">
                  {item.title.replace(/^\d+\.\s*/, '')}
                </span>
              </button>
            ))}
          </nav>

          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex shrink-0 items-center gap-1 border-b border-panel-border px-4 py-2 lg:hidden">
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
                    onClick={() => onSelectStep(index)}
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
            </div>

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
                  onClick={onBack}
                  className="cursor-pointer rounded-md border border-panel-border px-2.5 py-1.5 text-[11px] text-slate-300 transition-colors hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Back
                </button>
                <button
                  type="button"
                  data-testid="framework-next"
                  onClick={onNext}
                  className="cursor-pointer rounded-md bg-accent px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-accent/85"
                >
                  {isLast ? 'Restart' : 'Next'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function InterviewFramework() {
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="framework-open"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={cn(
          'flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors',
          open
            ? 'border-accent/60 bg-accent/10 text-accent'
            : 'border-panel-border text-slate-200 hover:border-slate-500',
        )}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" />
          <path d="M20 17v5H6.5a2.5 2.5 0 0 1 0-5" />
        </svg>
        <span>Framework</span>
        <span className="font-mono text-[10px] text-muted">
          {stepIndex + 1}/{FRAMEWORK_STEPS.length}
        </span>
      </button>
      {open &&
        createPortal(
          <FrameworkDialog
            stepIndex={stepIndex}
            onSelectStep={setStepIndex}
            onClose={close}
            onBack={() => setStepIndex((index) => Math.max(0, index - 1))}
            onNext={() =>
              setStepIndex((index) =>
                index === FRAMEWORK_STEPS.length - 1 ? 0 : index + 1,
              )
            }
          />,
          document.body,
        )}
    </>
  );
}

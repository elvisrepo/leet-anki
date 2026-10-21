'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

const SOURCE_URL = 'https://www.techinterviewhandbook.org/coding-interview-cheatsheet/';
const ALGORITHMS_URL = 'https://www.techinterviewhandbook.org/algorithms/study-cheatsheet/';
const TECHNIQUES_URL = 'https://www.techinterviewhandbook.org/coding-interview-techniques/';
const SELF_INTRO_URL = 'https://www.techinterviewhandbook.org/self-introduction/';
const FINAL_QUESTIONS_URL = 'https://www.techinterviewhandbook.org/final-questions/';

interface FrameworkCheck {
  text: string;
  details?: string[];
}

interface FrameworkStep {
  title: string;
  intro?: string;
  checks: FrameworkCheck[];
  donts: string[];
  resources?: { label: string; href: string }[];
}

const STEPS: FrameworkStep[] = [
  {
    title: 'Make a good self introduction',
    checks: [
      {
        text: 'Introduce yourself in a few sentences under a minute or two.',
        details: ['Cover the essentials and follow a prepared self-introduction.'],
      },
      {
        text: 'Sound enthusiastic!',
        details: [
          'Speak with a smile and you will naturally sound more engaging.',
        ],
      },
    ],
    donts: [
      'Do not spend too long on your self introduction as you will have less time left to code.',
    ],
    resources: [{ label: 'Self-introduction guide', href: SELF_INTRO_URL }],
  },
  {
    title: 'Upon receiving the question, make clarifications',
    intro:
      'Do not jump into coding right away. Coding questions tend to be vague and underspecified on purpose to gauge your attention to detail and carefulness. Ask at least 2–3 clarifying questions.',
    checks: [
      {
        text: 'Paraphrase and repeat the question back at the interviewer.',
        details: ['Make sure you understand exactly what they are asking.'],
      },
      {
        text: 'Clarify assumptions.',
        details: [
          'A tree-like diagram could be a graph that allows cycles; a naive recursive solution may not work.',
          'Can you modify the original array, graph, or data structure in any way?',
          'How is the input stored?',
          'If you are given a dictionary of words, is it a list of strings or a trie?',
          'Is the input array sorted? This decides between binary and linear search.',
        ],
      },
      {
        text: 'Clarify the input value range.',
        details: ['How big can the inputs get, and what is the range?'],
      },
      {
        text: 'Clarify the input value format.',
        details: [
          'Negative? Floating point? Empty? Null? Duplicates? Extremely large?',
        ],
      },
      {
        text: 'Work through a simplified example to confirm you understood the question.',
        details: [
          'For a palindrome checker, try "KAYAK" → true and "MOUSE" → false, then check those cases with the interviewer.',
        ],
      },
    ],
    donts: [
      'Do not jump into coding right away or before the interviewer gives you the green light.',
    ],
    resources: [{ label: 'Algorithms cheatsheets', href: ALGORITHMS_URL }],
  },
  {
    title: 'Work out and optimize your approach with the interviewer',
    intro:
      'Do not jump straight into coding. Expect a two-way discussion about the correct approach, including time and space complexity. It can take 5–10 minutes depending on the question, and gives the interviewer a chance to guide you with hints.',
    checks: [
      {
        text: 'If you get stuck, use a structured way to jog your memory and find an approach.',
      },
      {
        text: 'Explain a few approaches at a high level.',
        details: [
          'Discuss tradeoffs as if you and the interviewer are collaborating. For Two Sum, compare nested loops (O(n²) time, O(1) space) with a one-pass hash table (O(n) time, O(n) space), then choose the better one.',
        ],
      },
      {
        text: 'State and explain the time and space complexity.',
        details: [
          'Explain why: for example, O(n²) because of nested loops, or O(n) because of an extra array.',
        ],
      },
      {
        text: 'Agree on the ideal approach and optimize it.',
        details: [
          'Identify repeated, duplicated, or overlapping computations and reduce them with caching.',
        ],
      },
    ],
    donts: [
      'Do not jump into coding before the interviewer gives you the green light.',
      'Do not ignore any piece of information given.',
      'Do not appear unsure about your approach or analysis.',
    ],
    resources: [{ label: 'Techniques to solve questions', href: TECHNIQUES_URL }],
  },
  {
    title: 'Code out your solution while talking through it',
    checks: [
      {
        text: 'Only start coding after you have explained your approach and the interviewer has given you the green light.',
      },
      {
        text: 'Explain what you are trying to achieve as you code.',
        details: [
          'Compare different coding approaches where relevant to demonstrate mastery of your language.',
        ],
      },
      {
        text: 'Code at a reasonable speed.',
        details: [
          'Slow enough that you can explain the code, but not so slow that you run out of time for follow-ups.',
        ],
      },
      {
        text: 'Write actual compilable, working code where possible.',
        details: ['Not pseudocode.'],
      },
      {
        text: 'Write clean, straightforward code with as few syntax errors or bugs as possible.',
      },
      {
        text: 'Use variable names that explain your code.',
        details: [
          'Prefer `multiplesOfThree` over `array` or `numbers`, so the code explains itself.',
        ],
      },
      {
        text: 'Ask permission to use trivial functions you do not implement.',
        details: ['`reduce`, `filter`, `min`, and `max` are usually fine.'],
      },
      {
        text: 'Write in a modular fashion.',
        details: [
          'Start with high-level functions, then break them into smaller helpers such as `gatherMaterials()`, `assemble()`, and `makeEngine()`.',
        ],
      },
      {
        text: 'Say when you are cutting corners.',
        details: [
          'Explain what you would do in a non-interview setting, for example use a regex instead of `split()` when edge cases matter.',
        ],
      },
      {
        text: 'Manage whiteboard space on onsite interviews.',
      },
    ],
    donts: [
      'Do not interrupt the interviewer; they may be trying to give you a hint.',
      'Do not spend too much time writing comments.',
      'Do not repeat yourself.',
      'Do not use bad variable names: extremely verbose or single-character names, unless they are common like `i` and `n`.',
      'Do not copy and paste code without checking that variable names still match.',
    ],
  },
  {
    title: 'After coding, check your code and add test cases',
    intro:
      'Once you are done coding, do not announce that you are done. Interviewers expect you to start scanning for mistakes and adding test cases.',
    checks: [
      {
        text: 'Scan through your code for mistakes such as off-by-one errors.',
        details: [
          'Read it with fresh eyes as if it were written by someone else, and talk through how you spot mistakes.',
        ],
      },
      {
        text: 'Brainstorm edge cases with the interviewer and add test cases.',
        details: [
          'Consider large inputs, empty sets, single-item sets, negative numbers, duplicates, and other boundaries.',
        ],
      },
      {
        text: 'Step through your code with those test cases.',
      },
      {
        text: 'Look for places where you can refactor.',
      },
      {
        text: 'Reiterate the time and space complexity of your code.',
        details: [
          'This helps you spot code that no longer matches the original complexity.',
        ],
      },
      {
        text: 'Explain tradeoffs and how the code could be improved with more time.',
      },
    ],
    donts: [
      'Do not immediately announce that you are done coding. Do the checks first.',
      'Do not argue with the interviewer. They may be wrong, but that is very unlikely when they know the question.',
    ],
  },
  {
    title: 'At the end of the interview, leave a good impression',
    checks: [
      {
        text: 'Ask good final questions tailored to the company.',
        details: ['Prepare a few in advance; see the final questions guide.'],
      },
      {
        text: 'Thank the interviewer for their time.',
      },
    ],
    donts: ['Do not end the interview without asking any questions.'],
    resources: [{ label: 'Final questions to ask', href: FINAL_QUESTIONS_URL }],
  },
];

function InlineText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, index) =>
        part.startsWith('`') && part.endsWith('`') ? (
          <code
            key={index}
            className="rounded bg-white/5 px-1 py-0.5 font-mono text-[0.95em] text-slate-200"
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3 w-3"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3 w-3"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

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
  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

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
          <h2 id="interview-framework-title" className="text-sm font-semibold text-white">
            Interview framework
          </h2>
          <span className="rounded-full bg-accent/15 px-2 py-0.5 font-mono text-[10px] text-accent">
            {stepIndex + 1}/{STEPS.length}
          </span>
          <button
            type="button"
            data-testid="framework-close"
            aria-label="Close interview framework"
            onClick={onClose}
            className="ml-auto cursor-pointer rounded-md px-2 py-0.5 text-xl leading-none text-muted transition-colors hover:text-slate-200"
          >
            ×
          </button>
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav
            aria-label="Interview framework steps"
            className="hidden min-h-0 overflow-y-auto border-r border-panel-border p-2 lg:block"
          >
            {STEPS.map((item, index) => (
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
                <span className="min-w-0 text-[11px] leading-snug">{item.title}</span>
              </button>
            ))}
          </nav>

          <div className="flex min-h-0 min-w-0 flex-col">
            <div className="flex shrink-0 items-center gap-1 border-b border-panel-border px-4 py-2 lg:hidden">
              <span className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                Steps
              </span>
              <div className="ml-auto flex items-center gap-1">
                {STEPS.map((item, index) => (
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

            <div ref={contentRef} data-testid="framework-content" className="min-h-0 flex-1 overflow-y-auto">
              <article className="px-4 py-4 sm:px-5">
                <p className="text-[10px] font-semibold tracking-wide text-accent uppercase">
                  Step {stepIndex + 1} of {STEPS.length}
                </p>
                <h3
                  data-testid="framework-title"
                  className="mt-1 text-lg leading-snug font-semibold text-white"
                >
                  {step.title}
                </h3>
                {step.intro && (
                  <p className="mt-2 text-xs leading-relaxed text-muted">{step.intro}</p>
                )}

                <div className="mt-4 space-y-3">
                  {step.checks.map((check) => (
                    <div key={check.text} className="flex gap-2.5">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-emerald-500/10 text-emerald-400">
                        <CheckIcon />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs leading-relaxed text-slate-200">
                          <InlineText text={check.text} />
                        </p>
                        {check.details && check.details.length > 0 && (
                          <div className="mt-1.5 border-l border-panel-border pl-2.5">
                            {check.details.map((detail) => (
                              <p
                                key={detail}
                                className="mt-1 text-[11px] leading-relaxed text-muted first:mt-0"
                              >
                                <InlineText text={detail} />
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 rounded-lg border border-rose-500/20 bg-rose-500/[0.04] px-3 py-2.5">
                  <h4 className="text-[10px] font-semibold tracking-wide text-rose-300 uppercase">
                    Avoid
                  </h4>
                  <div className="mt-2 space-y-2">
                    {step.donts.map((dont) => (
                      <div key={dont} className="flex gap-2.5">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-rose-500/10 text-rose-400">
                          <XIcon />
                        </span>
                        <p className="min-w-0 text-[11px] leading-relaxed text-rose-200/80">
                          <InlineText text={dont} />
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {step.resources && step.resources.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {step.resources.map((resource) => (
                      <a
                        key={resource.href}
                        href={resource.href}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-md border border-panel-border px-2.5 py-1.5 text-[10px] text-slate-300 transition-colors hover:border-accent/60 hover:text-accent"
                      >
                        {resource.label} ↗
                      </a>
                    ))}
                  </div>
                )}
              </article>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-panel-border px-4 py-2.5">
              <a
                data-testid="framework-source"
                href={SOURCE_URL}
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
        <span className="font-mono text-[10px] text-muted">{stepIndex + 1}/{STEPS.length}</span>
      </button>
      {open &&
        createPortal(
          <FrameworkDialog
            stepIndex={stepIndex}
            onSelectStep={setStepIndex}
            onClose={close}
            onBack={() => setStepIndex((index) => Math.max(0, index - 1))}
            onNext={() =>
              setStepIndex((index) => (index === STEPS.length - 1 ? 0 : index + 1))
            }
          />,
          document.body,
        )}
    </>
  );
}

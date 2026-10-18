'use client';

import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css';
import { ExcalidrawCanvas } from '@/components/excalidraw-canvas';
import { EmbedView, ProblemCardView } from '@/components/journal-blocks';
import { PythonRunPanel } from '@/components/python-run-panel';
import type { CodeBlock, JournalBlock } from '@/lib/journal';
import type { ProblemCard } from '@/lib/queries';

const MARKDOWN_COMPONENTS: Components = {
  h1: (props) => <h1 className="mt-4 mb-3 text-2xl font-semibold text-white" {...props} />,
  h2: (props) => <h2 className="mt-6 mb-2 text-xl font-semibold text-white" {...props} />,
  h3: (props) => <h3 className="mt-4 mb-2 text-base font-semibold text-white" {...props} />,
  p: (props) => <p className="my-2 leading-relaxed text-slate-200" {...props} />,
  ul: (props) => <ul className="my-2 list-disc pl-5 text-slate-200" {...props} />,
  ol: (props) => <ol className="my-2 list-decimal pl-5 text-slate-200" {...props} />,
  li: (props) => <li className="my-0.5" {...props} />,
  a: ({ href, ...props }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-accent underline underline-offset-2"
      {...props}
    />
  ),
  blockquote: (props) => (
    <blockquote className="my-3 border-l-2 border-slate-500 pl-3 text-slate-300 italic" {...props} />
  ),
  hr: () => <hr className="my-4 border-panel-border" />,
  strong: (props) => <strong className="font-semibold text-white" {...props} />,
  table: (props) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...props} />
    </div>
  ),
  th: (props) => (
    <th className="border border-panel-border px-2 py-1 text-left text-slate-300" {...props} />
  ),
  td: (props) => <td className="border border-panel-border px-2 py-1 text-slate-200" {...props} />,
  pre: (props) => (
    <pre
      className="my-3 overflow-x-auto rounded-lg border border-panel-border p-3 text-[13px] leading-relaxed"
      {...props}
    />
  ),
  code: ({ className, children, ...props }) =>
    className ? (
      <code className={`${className} font-mono`} {...props}>
        {children}
      </code>
    ) : (
      <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.9em] text-slate-200" {...props}>
        {children}
      </code>
    ),
};

function CodeBlockView({ block }: { block: CodeBlock }) {
  const language =
    block.language && block.language !== 'plaintext' && hljs.getLanguage(block.language)
      ? block.language
      : 'plaintext';
  const html = block.code
    ? hljs.highlight(block.code, { language, ignoreIllegals: true }).value
    : '';
  return (
    <div className="overflow-hidden rounded-lg border border-panel-border">
      <div className="border-b border-panel-border bg-[#12141a] px-3 py-1.5">
        <span className="text-[10px] font-medium tracking-wider text-muted uppercase">
          {language === 'plaintext' ? 'code' : language}
        </span>
      </div>
      <pre className="hljs overflow-x-auto p-3 text-[13px] leading-relaxed">
        <code dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
      {block.language === 'python' && <PythonRunPanel code={block.code} />}
    </div>
  );
}

export function JournalReader({
  blocks,
  cards,
}: {
  blocks: JournalBlock[];
  cards: Record<number, ProblemCard>;
}) {
  return (
    <div className="space-y-5">
      {blocks.length === 0 && (
        <p className="rounded-lg border border-dashed border-panel-border px-4 py-6 text-center text-sm text-muted">
          Empty entry — switch to Edit to add content.
        </p>
      )}

      {blocks.map((block) => {
        if (block.type === 'text') {
          return (
            <div key={block.id}>
              <Markdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeHighlight]}
                components={MARKDOWN_COMPONENTS}
              >
                {block.text}
              </Markdown>
            </div>
          );
        }
        if (block.type === 'code') {
          return <CodeBlockView key={block.id} block={block} />;
        }
        if (block.type === 'board') {
          return (
            <div
              key={block.id}
              className="relative h-[420px] overflow-hidden rounded-lg border border-panel-border"
            >
              <ExcalidrawCanvas
                readOnly
                initialElements={
                  ((block.scene as { elements?: unknown } | null)?.elements ?? []) as unknown[]
                }
              />
            </div>
          );
        }
        if (block.type === 'image') {
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={block.id}
              src={`/api/assets/${block.assetId}`}
              alt=""
              className="max-w-full rounded-lg border border-panel-border"
            />
          );
        }
        if (block.type === 'embed') {
          return <EmbedView key={block.id} block={block} />;
        }
        return <ProblemCardView key={block.id} block={block} card={cards[block.problemId]} />;
      })}
    </div>
  );
}

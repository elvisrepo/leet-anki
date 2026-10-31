'use client';
import { rehypeNotebookBreaks } from '@/lib/notebook-breaks';
import { remarkNotebookContainers } from '@/lib/notebook-containers';
import { rehypeTextColors } from '@/lib/text-colors';
import { useMemo } from 'react';
import { isMissingDocumentLink, MISSING_DOCUMENT_LABEL } from '@/lib/document-link-state';
import Markdown, { type Components } from 'react-markdown';
import Link from 'next/link';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { useKnowledge } from './knowledge-context';
import { linkWikiMarkdown } from '@/lib/knowledge';
import 'highlight.js/styles/github-dark.css';

export function KnowledgeMarkdown({ children, components }: { children: string; components?: Components }) {
  const { documents, cursor } = useKnowledge();
  const availableIds = useMemo(() => new Set(documents.map((doc) => doc.id)), [documents]);
  return <Markdown remarkPlugins={[remarkNotebookContainers, remarkGfm]} rehypePlugins={[rehypeNotebookBreaks, rehypeTextColors, rehypeHighlight]} components={{
    ...components,
    a: ({ href, children }) => href && isMissingDocumentLink(href, availableIds, Boolean(cursor))
      ? <span data-missing-document-link="" title={MISSING_DOCUMENT_LABEL}>{children}</span>
      : href?.startsWith('/') && !href.startsWith('//')
      ? <Link className="text-accent underline underline-offset-2" href={href}>{children}</Link>
      : <a className="text-accent underline underline-offset-2" href={href} target="_blank" rel="noreferrer">{children}</a>,
  }}>{linkWikiMarkdown(children, documents)}</Markdown>;
}

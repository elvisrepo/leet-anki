'use client';
import Markdown, { type Components } from 'react-markdown';
import Link from 'next/link';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { useKnowledge } from './knowledge-context';
import { linkWikiMarkdown } from '@/lib/knowledge';
import 'highlight.js/styles/github-dark.css';

export function KnowledgeMarkdown({ children, components }: { children: string; components?: Components }) {
  const { documents } = useKnowledge();
  return <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={{
    ...components,
    a: ({ href, children }) => href?.startsWith('/') && !href.startsWith('//')
      ? <Link className="text-accent underline underline-offset-2" href={href}>{children}</Link>
      : <a className="text-accent underline underline-offset-2" href={href} target="_blank" rel="noreferrer">{children}</a>,
  }}>{linkWikiMarkdown(children, documents)}</Markdown>;
}

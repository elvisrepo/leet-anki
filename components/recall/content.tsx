import { rehypeNotebookBreaks } from '@/lib/notebook-breaks';
import { remarkNotebookContainers } from '@/lib/notebook-containers';
import { rehypeTextColors } from '@/lib/text-colors';
import Markdown from 'react-markdown';
import Link from 'next/link';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/github-dark.css';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
export function RecallContent({ value, format = 'plain' }: { value: string; format?: 'plain' | 'markdown' }) {
  return format === 'plain' ? <div className="whitespace-pre-wrap break-words">{value}</div> : <div className="journal-prose min-w-0 overflow-x-auto break-words [&_img]:max-h-80 [&_img]:object-contain"><Markdown remarkPlugins={[remarkNotebookContainers, remarkGfm, remarkMath]} rehypePlugins={[rehypeNotebookBreaks, rehypeTextColors, rehypeHighlight, [rehypeKatex, { trust: false, strict: 'ignore' }]]} components={{ a: ({ href, children }) => href?.startsWith('/') && !href.startsWith('//') ? <Link href={href}>{children}</Link> : <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>{value}</Markdown></div>;
}

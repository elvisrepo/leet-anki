'use client';

import Markdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function handbookUrl(url: string, sourceUrl: string) {
  const clean = url.replace(/\.md(?=[?#]|$)/, '/');
  if (url.startsWith('.')) return new URL(clean, new URL('../', sourceUrl)).href;
  if (url.startsWith('/') || url.startsWith('#')) return new URL(clean, sourceUrl).href;
  return defaultUrlTransform(url);
}
export function GuideText({ children, sourceUrl }: { children: string; sourceUrl: string }) {
  return <div className="text-xs leading-relaxed text-slate-300 [overflow-wrap:anywhere]"><Markdown remarkPlugins={[remarkGfm]} urlTransform={(url) => handbookUrl(url, sourceUrl)} components={{
    p: ({ children }) => <p className="my-3">{children}</p>,
    h2: ({ children }) => <h2 className="mt-5 mb-2 text-sm font-semibold text-white">{children}</h2>,
    h3: ({ children }) => <h3 className="mt-5 mb-2 text-sm font-semibold text-white">{children}</h3>,
    h4: ({ children }) => <h4 className="mt-5 mb-2 text-sm font-semibold text-white">{children}</h4>,
    h5: ({ children }) => <h5 className="mt-5 mb-2 text-sm font-semibold text-white">{children}</h5>,
    ul: ({ children }) => <ul className="my-3 list-disc space-y-1.5 pl-5">{children}</ul>,
    ol: ({ children }) => <ol className="my-3 list-decimal space-y-1.5 pl-5">{children}</ol>,
    strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
    a: ({ href, children }) => <a className="text-accent underline underline-offset-2" href={href} target="_blank" rel="noreferrer">{children}</a>,
    pre: ({ children }) => <pre tabIndex={0} className="my-4 max-w-full overflow-x-auto rounded-lg border border-panel-border bg-background p-3">{children}</pre>,
    code: ({ className, children }) => <code className={className ? `${className} font-mono text-[11px]` : 'rounded bg-white/5 px-1 font-mono text-[11px]'}>{children}</code>,
    table: ({ children }) => <div className="my-3 max-w-full overflow-x-auto"><table className="w-full border-collapse text-left">{children}</table></div>,
    th: ({ children }) => <th className="border border-panel-border bg-white/5 px-2 py-1.5 font-semibold">{children}</th>,
    td: ({ children }) => <td className="border border-panel-border px-2 py-1.5 align-top">{children}</td>,
    // These are trusted upstream image URLs; keep them lazy and within the reader.
    // eslint-disable-next-line @next/next/no-img-element
    img: ({ src, alt }) => <img src={src} alt={alt ?? ''} loading="lazy" className="my-3 max-w-full rounded bg-white p-2" />,
    blockquote: ({ children }) => <blockquote className="border-l-2 border-accent pl-3 text-muted">{children}</blockquote>,
  }}>{children.replaceAll('<sup>2</sup>', '²')}</Markdown></div>;
}


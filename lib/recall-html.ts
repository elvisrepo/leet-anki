import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import sanitizeHtml from 'sanitize-html';
import TurndownService from 'turndown';
export function recallMarkdownHtml(value: string, origin: string) {
  const html = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkRehype, { handlers: {
    inlineMath: (_state, node) => ({ type: 'text', value: `\\(${String(node.value)}\\)` }),
    math: (_state, node) => ({ type: 'text', value: `\\[${String(node.value)}\\]` }),
  } }).use(rehypeStringify).processSync(value).toString();
  return sanitizeHtml(html, { allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img'], allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'] }, allowedSchemes: ['http', 'https'], transformTags: { img: (_tag, attrs) => { let src = ''; try { const url = new URL(attrs.src, origin); if (['http:', 'https:'].includes(url.protocol)) src = url.href; } catch {} return { tagName: 'img', attribs: { ...attrs, src } }; } } });
}
export function recallHtmlMarkdown(value: string) {
  const clean = sanitizeHtml(value.replace(/<div data-leetanki-source="true">[\s\S]*?<\/div>/g, ''), { allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img'], allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'] }, allowedSchemes: ['http', 'https'] });
  return new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(clean)
    .replace(/\\+\(/g, '$').replace(/\\+\)/g, '$')
    .replace(/\\+\[/g, () => '\n\n$$\n').replace(/\\+\]/g, () => '\n$$\n\n').trim();
}

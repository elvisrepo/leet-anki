import { remarkNotebookContainers, calloutKind } from './notebook-containers';
import { rehypeTextColors, textColor, colorStyle, type TextColorKind } from './text-colors';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import sanitizeHtml from 'sanitize-html';
import TurndownService from 'turndown';
const colorTransforms: Record<string, sanitizeHtml.Transformer> = Object.fromEntries((['text', 'highlight'] as TextColorKind[]).map(kind => {
  const tag = kind === 'text' ? 'span' : 'mark', attribute = kind === 'text' ? 'data-text-color' : 'data-highlight-color';
  return [tag, (_tag: string, attrs: Record<string, string>) => ({ tagName: tag, attribs: textColor(attrs[attribute]) ? { [attribute]: attrs[attribute], style: colorStyle(kind, attrs[attribute])! } : {} as Record<string, string> })];
}));
export function recallMarkdownHtml(value: string, origin: string) {
  const html = unified().use(remarkParse).use(remarkGfm).use(remarkNotebookContainers).use(remarkMath).use(remarkRehype, { allowDangerousHtml: true, handlers: {
    inlineMath: (_state, node) => ({ type: 'text', value: `\\(${String(node.value)}\\)` }),
    math: (_state, node) => ({ type: 'text', value: `\\[${String(node.value)}\\]` }),
  } }).use(rehypeTextColors).use(rehypeStringify).processSync(value).toString();
  return sanitizeHtml(html, { allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'mark', 'aside', 'details', 'summary'], allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'], span: ['data-text-color', 'style'], mark: ['data-highlight-color', 'style'], aside: ['data-notebook-callout', 'data-title'], details: ['data-notebook-section', 'data-title'] }, allowedSchemes: ['http', 'https'], transformTags: { ...colorTransforms, img: (_tag, attrs) => { let src = ''; try { const url = new URL(attrs.src, origin); if (['http:', 'https:'].includes(url.protocol)) src = url.href; } catch {} return { tagName: 'img', attribs: { ...attrs, src } }; } } });
}
export function recallHtmlMarkdown(value: string) {
  const clean = sanitizeHtml(value.replace(/<div data-leetanki-source="true">[\s\S]*?<\/div>/g, ''), { allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'mark', 'aside', 'details', 'summary'], allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'], span: ['data-text-color', 'style'], mark: ['data-highlight-color', 'style'], aside: ['data-notebook-callout', 'data-title'], details: ['data-notebook-section', 'data-title'] }, allowedSchemes: ['http', 'https'], transformTags: colorTransforms });
  const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
  turndown.addRule('notebook-containers', {
    filter: node => Boolean(node.nodeName === 'ASIDE' && calloutKind(node.getAttribute('data-notebook-callout')) || node.nodeName === 'DETAILS' && node.getAttribute('data-notebook-section') === 'true'),
    replacement: (_content, node) => {
      const element = node as HTMLElement, fold = element.nodeName === 'DETAILS';
      const clone = element.cloneNode(true) as HTMLElement;
      const heading = clone.firstElementChild;
      if (heading && (heading.tagName === 'SUMMARY' || heading.tagName === 'DIV')) heading.remove();
      const title = (element.getAttribute('data-title') || '').replace(/[\r\n]+/g, ' ').slice(0, 160);
      const body = turndown.turndown(clone.innerHTML);
      return `\n\n> [!${fold ? 'DETAILS' : element.getAttribute('data-notebook-callout')!.toUpperCase()}]${title ? ` ${title}` : ''}\n>\n${body.split('\n').map(line => `> ${line}`).join('\n')}\n\n`;
    },
  });
  turndown.addRule('text-colors', { filter: node => Boolean(node.nodeName === 'SPAN' && textColor(node.getAttribute('data-text-color')) || node.nodeName === 'MARK' && textColor(node.getAttribute('data-highlight-color'))), replacement: (content, node) => {
    const element = node as HTMLElement, tag = element.nodeName.toLowerCase(), attribute = tag === 'span' ? 'data-text-color' : 'data-highlight-color';
    return `<${tag} ${attribute}="${element.getAttribute(attribute)}">${content}</${tag}>`;
  } });
  return turndown.turndown(clean)
    .replace(/\\+\(/g, '$').replace(/\\+\)/g, '$')
    .replace(/\\+\[/g, () => '\n\n$$\n').replace(/\\+\]/g, () => '\n$$\n\n').trim();
}

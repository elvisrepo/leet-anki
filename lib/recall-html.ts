import { rehypeNotebookBreaks } from './notebook-breaks';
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
const checkboxTransform: sanitizeHtml.Transformer = (_tag, attrs) => attrs.type === 'checkbox' ? { tagName: 'input', attribs: { type: 'checkbox', disabled: '', ...(Object.hasOwn(attrs, 'checked') ? { checked: '' } : {}) } } : { tagName: 'span', attribs: {} };
const colorTransforms: Record<string, sanitizeHtml.Transformer> = Object.fromEntries((['text', 'highlight'] as TextColorKind[]).map(kind => {
  const tag = kind === 'text' ? 'span' : 'mark', attribute = kind === 'text' ? 'data-text-color' : 'data-highlight-color';
  return [tag, (_tag: string, attrs: Record<string, string>) => ({ tagName: tag, attribs: textColor(attrs[attribute]) ? { [attribute]: attrs[attribute], style: colorStyle(kind, attrs[attribute])! } : {} as Record<string, string> })];
}));
/** Reuse these constraints when the APKG media layer sanitizes a second time. */
export const recallFormattingTags = ['mark', 'aside', 'details', 'summary', 'input'];
export const recallFormattingAttributes = { code: ['class'], span: ['data-text-color', 'style'], mark: ['data-highlight-color', 'style'], aside: ['data-notebook-callout', 'data-title'], details: ['data-notebook-section', 'data-title'], input: ['type', 'checked', 'disabled'] };
export const recallFormattingTransforms = { ...colorTransforms, input: checkboxTransform };
export function recallMarkdownHtml(value: string, origin: string) {
  const html = unified().use(remarkParse).use(remarkGfm).use(remarkNotebookContainers).use(remarkMath).use(remarkRehype, { allowDangerousHtml: true, handlers: {
    inlineMath: (_state, node) => ({ type: 'text', value: `\\(${String(node.value)}\\)` }),
    math: (_state, node) => ({ type: 'text', value: `\\[${String(node.value)}\\]` }),
  } }).use(rehypeNotebookBreaks).use(rehypeTextColors).use(rehypeStringify).processSync(value).toString();
  return sanitizeHtml(html, { allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'mark', 'aside', 'details', 'summary', 'input'], allowedAttributes: { code: ['class'], a: ['href', 'title'], img: ['src', 'alt', 'title'], span: ['data-text-color', 'style'], mark: ['data-highlight-color', 'style'], aside: ['data-notebook-callout', 'data-title'], details: ['data-notebook-section', 'data-title'], input: ['type', 'checked', 'disabled'] }, allowedSchemes: ['http', 'https'], transformTags: { ...colorTransforms, input: checkboxTransform, a: (_tag, attrs) => { let href = attrs.href?.startsWith('#') ? attrs.href : ''; try { const url = attrs.href && !attrs.href.startsWith('#') ? new URL(attrs.href, origin) : null; if (url && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) href = url.href; } catch {} return { tagName: 'a', attribs: { ...attrs, href } }; }, img: (_tag, attrs) => { let src = ''; try { const url = new URL(attrs.src, origin); if (['http:', 'https:'].includes(url.protocol)) src = url.href; } catch {} return { tagName: 'img', attribs: { ...attrs, src } }; } } });
}
export function recallHtmlMarkdown(value: string) {
  const clean = sanitizeHtml(value.replace(/<div data-leetanki-source="true">[\s\S]*?<\/div>/g, ''), { allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'mark', 'aside', 'details', 'summary', 'input'], allowedAttributes: { code: ['class'], a: ['href', 'title'], img: ['src', 'alt', 'title'], span: ['data-text-color', 'style'], mark: ['data-highlight-color', 'style'], aside: ['data-notebook-callout', 'data-title'], details: ['data-notebook-section', 'data-title'], input: ['type', 'checked', 'disabled'] }, allowedSchemes: ['http', 'https'], transformTags: { ...colorTransforms, input: checkboxTransform } });
  const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
  turndown.addRule('markdown-tables', {
    filter: 'table',
    replacement: (_content, node) => {
      const table = node as HTMLElement;
      const rows = Array.from(table.querySelectorAll('tr')).filter(row => row.closest('table') === table).map(row => Array.from(row.children).filter(cell => ['TD', 'TH'].includes(cell.tagName)).map(cell => turndown.turndown(cell.innerHTML).trim().replace(/ {2}\n/g, '<br>').replace(/\\\n/g, '<br>').replace(/\n/g, '<br>').replace(/(?<!\\)\|/g, '\\|')));
      if (!rows.length) return '';
      const width = Math.max(...rows.map(row => row.length));
      const line = (row: string[]) => `| ${Array.from({ length: width }, (_, index) => row[index] ?? '').join(' | ')} |`;
      return `\n\n${line(rows[0])}\n${line(Array(width).fill('---'))}\n${rows.slice(1).map(line).join('\n')}\n\n`;
    },
  });
  turndown.addRule('task-list-items', {
    filter: node => node.nodeName === 'LI' && Array.from(node.children).some(child => child.matches('input[type="checkbox"]')),
    replacement: (_content, node) => {
      const element = (node as HTMLElement).cloneNode(true) as HTMLElement;
      const input = Array.from(element.children).find(child => child.matches('input[type="checkbox"]'))!;
      const checked = input.hasAttribute('checked'); input.remove();
      return `- [${checked ? 'x' : ' '}] ${turndown.turndown(element.innerHTML).trim().replace(/\n/g, '\n  ')}\n`;
    },
  });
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

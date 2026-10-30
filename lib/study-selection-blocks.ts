import sanitizeHtml from 'sanitize-html';
import TurndownService from 'turndown';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { randomUUID } from 'node:crypto';
import { studySelection } from './study-selection.mjs';
import { safeSourceUrl } from './study';
import { validateBlocks, type JournalBlock } from './journal';

/** Convert untrusted selection HTML into ordinary Markdown and separate code blocks. */
export function studySelectionBlocks(input: unknown, sourceUrl: string): JournalBlock[] {
  const selection = studySelection(input); if (!selection) return [];
  const source = safeSourceUrl(sourceUrl); if (!source) throw new Error('Choose an HTTP(S) source URL.');
  let markdown = selection.text;
  if (selection.html) {
    const clean = sanitizeHtml(selection.html, {
      allowedTags: ['p', 'div', 'section', 'article', 'span', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 's', 'del', 'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
      allowedAttributes: { a: ['href'], ol: ['start'], pre: ['class', 'data-language'], code: ['class', 'data-language'] }, allowedSchemes: ['http', 'https'],
      nonTextTags: ['script', 'style', 'textarea', 'button', 'select', 'iframe', 'svg'],
      transformTags: { a: (_tag, attrs) => { const attribs: Record<string, string> = {}; try { const href = safeSourceUrl(new URL(attrs.href, source).href); if (href) attribs.href = href; } catch { /* invalid link */ } return { tagName: 'a', attribs }; } },
    });
    const convert = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
    convert.addRule('selectionCode', { filter: 'pre', replacement: (_content, node) => {
      const pre = node as HTMLElement, code = pre.querySelector('code') || pre;
      const classes = `${code.getAttribute('class') || ''} ${pre.getAttribute('class') || ''}`;
      const hint = code.getAttribute('data-language') || pre.getAttribute('data-language') || /(?:language|lang)-([\w+#.-]+)/.exec(classes)?.[1] || '';
      const language = /^[\w+#.-]{1,40}$/.test(hint) ? hint : '';
      const text = code.textContent || '', fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(match => match[0].length + 1)));
      return `\n\n${fence}${language}\n${text.replace(/\n$/, '')}\n${fence}\n\n`;
    } });
    markdown = convert.turndown(clean).trim() || selection.text;
  }
  const blocks: JournalBlock[] = [], tree = fromMarkdown(markdown);
  let cursor = 0;
  const textBlock = (text: string) => { if (text.trim()) blocks.push({ id: randomUUID(), type: 'text', text: text.trim() }); };
  for (const node of tree.children) {
    if (node.type !== 'code' || node.position?.start.offset === undefined || node.position.end.offset === undefined) continue;
    textBlock(markdown.slice(cursor, node.position.start.offset));
    const aliases: Record<string, string> = { py: 'python', python3: 'python', js: 'javascript', ts: 'typescript', 'c++': 'cpp' };
    const language = node.lang?.slice(0, 40).toLowerCase() || 'plaintext';
    blocks.push({ id: randomUUID(), type: 'code', language: aliases[language] || language, code: node.value }); cursor = node.position.end.offset;
  }
  textBlock(markdown.slice(cursor));
  blocks.push({ id: randomUUID(), type: 'text', text: `Source: ${source}` });
  const valid = validateBlocks(blocks); if (!valid.ok) throw new Error(valid.error);
  return valid.blocks;
}

import sanitizeHtml from 'sanitize-html';
import TurndownService from 'turndown';
import { plainToMarkdown } from './recall-presentation';
/** Convert captured DOM semantics to portable Markdown, never importing page scripts or styles. */
export function selectionMarkdown(selection: { text: string; html?: string }, source: string) {
  if (!selection.html) return { markdown: plainToMarkdown(selection.text), formatted: false };
  const safeUrl = (value: string) => { try { const url = new URL(value, source); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; } };
  const html = sanitizeHtml(selection.html, {
    allowedTags: ['p','div','section','article','span','br','hr','h1','h2','h3','h4','h5','h6','strong','b','em','i','s','del','blockquote','ul','ol','li','pre','code','a','img','table','thead','tbody','tfoot','tr','th','td'],
    allowedAttributes: { span:['data-selection-math'], a:['href'], img:['src','alt'], ol:['start'], code:['class','data-language'], pre:['class','data-language'] },
    allowedSchemes: ['http','https'], nonTextTags:['script','style','button','textarea','select','iframe','svg'],
    transformTags: { a: (_tag,attrs)=>({tagName:'a',attribs:{href:safeUrl(attrs.href)}}), img:(_tag,attrs)=>({tagName:'img',attribs:{src:safeUrl(attrs.src),alt:attrs.alt || ''}}) },
  });
  const convert = new TurndownService({headingStyle:'atx',codeBlockStyle:'fenced',bulletListMarker:'-'});
  convert.addRule('math', { filter: node => node.nodeName === 'SPAN' && node.hasAttribute('data-selection-math'), replacement: (_content,node) => {
    const latex=node.textContent || ''; return (node as HTMLElement).getAttribute('data-selection-math') === 'display' ? `\n\n$$\n${latex}\n$$\n\n` : `$${latex}$`;
  } });
  convert.addRule('code', { filter:'pre',replacement:(_content,node)=>{
    const pre=node as HTMLElement, code=pre.querySelector('code') || pre;
    const hint=code.getAttribute('data-language') || pre.getAttribute('data-language') || /(?:language|lang)-([\w+#.-]+)/.exec(`${code.className} ${pre.className}`)?.[1] || '';
    const language=/^[\w+#.-]{1,40}$/.test(hint) ? hint : '', text=code.textContent || '';
    const fence='`'.repeat(Math.max(3,...[...text.matchAll(/`+/g)].map(value=>value[0].length+1)));
    return `\n\n${fence}${language}\n${text.replace(/\n$/,'')}\n${fence}\n\n`;
  }});
  convert.addRule('table', {filter:'table',replacement:(_content,node)=>{
    const rows=Array.from((node as HTMLElement).querySelectorAll('tr')).map(row=>Array.from(row.children).filter(cell=>['TD','TH'].includes(cell.tagName)).map(cell=>convert.turndown(cell.innerHTML).trim().replace(/\n+/g,'<br>').replace(/\|/g,'\\|'))).filter(row=>row.length);
    if (!rows.length) return '';
    const columns=Math.max(...rows.map(row=>row.length));
    const line=(row:string[])=>`| ${Array.from({length:columns},(_,index)=>row[index] || '').join(' | ')} |`;
    return `\n\n${[line(rows[0]),line(Array(columns).fill('---')),...rows.slice(1).map(line)].join('\n')}\n\n`;
  }});
  convert.addRule('strike',{filter:['s','del'],replacement:content=>`~~${content}~~`});
  const markdown=convert.turndown(html).trim() || plainToMarkdown(selection.text);
  if (markdown.length>90000) throw new Error('The formatted selection is too large. Select a smaller passage.');
  return {markdown,formatted:true};
}

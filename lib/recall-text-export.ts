import Papa from 'papaparse';
import { escapeRecallHtml } from './recall-text';
import { recallMarkdownHtml } from './recall-html';
import { recallSides, type RecallPresentation } from './recall-presentation';
export function exportRecallText(cards: { id: string; question: string; answer: string; deck: string; tags: string[]; sourceHref: string | null; presentation?: RecallPresentation }[], format: 'csv' | 'tsv', origin: string) {
  const delimiter = format === 'csv' ? ',' : '\t';
  const rows = cards.map((card) => {
    const source = card.sourceHref ? new URL(card.sourceHref, origin).href : '';
    const sides = recallSides(card);
    const html = (text: string) => card.presentation?.format === 'markdown' ? recallMarkdownHtml(text, origin) : `<div>${escapeRecallHtml(text)}</div>`;
    const front = html(sides.front);
    const answer = html(sides.back) + (source ? `<div data-leetanki-source="true"><a href="${escapeRecallHtml(source)}">Open source</a></div>` : '');
    return [front, answer, card.deck, card.tags.join(' '), `leetanki:${card.id}`, source, JSON.stringify({ question: card.question, answer: card.answer, presentation: card.presentation ?? { format: 'plain', cloze: null }, front, back: answer })];
  });
  const columns = ['Front', 'Back', 'Deck', 'Tags', 'ID', 'Source', 'App data'];
  return [`#separator:${format === 'csv' ? 'Comma' : 'Tab'}`, '#html:true', '#notetype:Basic', '#deck column:3', '#tags column:4', '#columns:' + columns.join(delimiter), Papa.unparse(rows, { delimiter, quotes: true, newline: '\r\n' })].join('\r\n');
}

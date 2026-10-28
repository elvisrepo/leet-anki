import { z } from 'zod';
export const recallPresentation = z.object({ format: z.enum(['plain', 'markdown']).default('plain'), cloze: z.number().int().min(1).max(99).nullable().default(null) });
export type RecallPresentation = z.infer<typeof recallPresentation>;
export type RecallMode = 'basic' | 'reversed' | 'cloze';
/** Balance single braces so LaTeX with fraction expressions can be hidden too. */
function deletions(text: string) {
  const result: { start: number; end: number; number: number; body: string }[] = [];
  const marker = /\{\{c([1-9]\d?)::/g;
  for (let match; (match = marker.exec(text));) {
    const start = marker.lastIndex; let depth = 0;
    for (let i = start; i < text.length - 1; i++) {
      if (!depth && text.slice(i, i + 2) === '}}') {
        const body = text.slice(start, i);
        if (body.split('::')[0].trim() && !/\{\{c\d+::/.test(body)) result.push({ start: match.index, end: i + 2, number: Number(match[1]), body });
        marker.lastIndex = i + 2; break;
      }
      if (text[i] === '{') depth++;
      if (text[i] === '}') depth = Math.max(0, depth - 1);
    }
  }
  return result;
}
export function clozeNumbers(text: string): number[] {
  return [...new Set(deletions(text).map((match) => match.number))].sort((a, b) => a - b);
}
export function clozeText(text: string, number: number, reveal: boolean) {
  let result = '', cursor = 0;
  for (const match of deletions(text)) {
    const [answer, ...hint] = match.body.split('::');
    result += text.slice(cursor, match.start) + (match.number === number && !reveal ? `[${hint.join('::') || '…'}]` : answer);
    cursor = match.end;
  }
  return result + text.slice(cursor);
}
export function recallSides(card: { question: string; answer: string; presentation?: RecallPresentation }) {
  const number = card.presentation?.cloze;
  return number ? { front: clozeText(card.question, number, false), back: clozeText(card.question, number, true) + (card.answer ? '\n\n' + card.answer : '') } : { front: card.question, back: card.answer };
}
export function validatePresentation(question: string, presentation: RecallPresentation) {
  if (presentation.cloze && !clozeNumbers(question).includes(presentation.cloze)) throw new Error(`The text must contain {{c${presentation.cloze}::answer}} for this card.`);
}

export function plainToMarkdown(text: string) { return text.replace(/([\\`*_{}\[\]()#+.!<>$~-])/g, '\\$1').replace(/\n/g, '  \n'); }

/** Export each independent app card as one native Cloze note, without extra siblings. */
export function isolateRecallCloze(text: string, number: number) {
  let result = '', cursor = 0;
  for (const match of deletions(text)) {
    result += text.slice(cursor, match.start) + (match.number === number ? `{{c1::${match.body}}}` : match.body.split('::')[0]);
    cursor = match.end;
  }
  return result + text.slice(cursor);
}

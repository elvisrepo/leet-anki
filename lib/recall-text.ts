import Papa from 'papaparse';
export const MAX_RECALL_TEXT_BYTES = 2_000_000;
export interface RecallColumnMap { question: number; answer: number; deck: number; tags: number; id: number; source: number }
export interface RecallTextOptions { delimiter: 'auto' | ',' | '\t' | ';'; header: boolean; html: boolean; defaultDeck: string; duplicates: 'skip' | 'update'; columns: RecallColumnMap }
export function parseRecallText(text: string, delimiter: RecallTextOptions['delimiter'] = 'auto', header?: boolean) {
  if (text.length > MAX_RECALL_TEXT_BYTES) throw new Error('Choose a text file smaller than 2 MB.');
  text = text.replace(/^\uFEFF/, '');
  const metadata: Record<string, string> = {};
  const lines = text.split(/\r?\n/); let start = 0;
  while (start < lines.length && (/^#(separator|html|columns|deck|tags|notetype|deck column|tags column|guid column|notetype column):/i.test(lines[start]) || !lines[start].trim())) {
    const match = lines[start].match(/^#([^:]+):(.*)$/); if (match) metadata[match[1].trim().toLowerCase()] = match[2].trim(); start++;
  }
  const aliases: Record<string, string> = { tab: '\t', comma: ',', semicolon: ';' };
  const separator = delimiter === 'auto' ? aliases[metadata.separator?.toLowerCase()] ?? '' : delimiter;
  const parsed = Papa.parse<string[]>(lines.slice(start).join('\n'), { delimiter: separator, skipEmptyLines: 'greedy' });
  const errors = parsed.errors.filter((e) => e.code !== 'UndetectableDelimiter');
  if (errors.length) throw new Error(`Could not parse the file: ${errors[0].message}`);
  const rows = parsed.data;
  if (rows.length > 1001) throw new Error('Import up to 1,000 cards at a time.');
  const width = Math.max(...rows.map((row) => row.length), 0);
  if (width > 100) throw new Error('The file has too many columns.');
  const names = metadata.columns ? Papa.parse<string[]>(metadata.columns, { delimiter: parsed.meta.delimiter || separator || '\t' }).data[0] : undefined;
  const recognized = rows[0]?.filter((s) => /^(front|back|question|answer|deck|tags|guid|id|source)$/i.test(s.trim())).length >= 2;
  const hasHeader = header ?? (!names && recognized);
  const headers = names ?? (hasHeader ? rows[0] : undefined) ?? Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
  const lookup = (values: string[]) => headers.findIndex((s) => values.includes(s.trim().toLowerCase()));
  const directive = (key: string) => metadata[key] && /^\d+$/.test(metadata[key]) ? Number(metadata[key]) - 1 : -1;
  return { headers, rows: hasHeader ? rows.slice(1) : rows, header: Boolean(hasHeader), html: metadata.html === 'true', defaultDeck: metadata.deck || 'General', delimiter: parsed.meta.delimiter,
    columns: { question: Math.max(0, lookup(['front', 'question'])), answer: lookup(['back', 'answer']) >= 0 ? lookup(['back', 'answer']) : 1,
      deck: directive('deck column') >= 0 ? directive('deck column') : lookup(['deck']), tags: directive('tags column') >= 0 ? directive('tags column') : lookup(['tags']),
      id: directive('guid column') >= 0 ? directive('guid column') : lookup(['id', 'guid', 'note id']), source: lookup(['source', 'source url']) } satisfies RecallColumnMap,
    globalTags: metadata.tags || '',
  };
}
export function escapeRecallHtml(value: string) { return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;').replace(/\r?\n/g, '<br>'); }

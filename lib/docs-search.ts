import { docHref, type DocSearchPage } from './docs-catalog';
export type DocSearchResult = { href: string; title: string; group: string; section?: string; snippet: string; score: number };
export function searchDocs(pages: DocSearchPage[], query: string): DocSearchResult[] {
  const words = query.toLowerCase().slice(0, 160).match(/[a-z0-9]+/g) ?? [];
  const useful = words.filter(word => !['how', 'do', 'i', 'the', 'a', 'an', 'to', 'in', 'on', 'is', 'can', 'my', 'it', 'and', 'for'].includes(word));
  const terms = useful.length ? useful : words; if (!terms.length) return [];
  const results: DocSearchResult[] = [];
  for (const page of pages) {
    const title = page.title.toLowerCase(), description = page.description.toLowerCase(), full = `${title} ${description} ${page.text.toLowerCase()}`;
    if (!terms.every(term => full.includes(term))) continue;
    const sections = page.sections.map(section => ({ ...section, score: terms.reduce((score, term) => score + (section.title.toLowerCase().includes(term) ? 8 : 0) + (section.text.toLowerCase().includes(term) ? 1 : 0), 0) })).sort((a, b) => b.score - a.score);
    const section = sections[0]?.score ? sections[0] : undefined;
    const score = terms.reduce((value, term) => value + (title.includes(term) ? 30 : 0) + (description.includes(term) ? 10 : 0), 0) + (section?.score ?? 0);
    const source = section?.text ?? page.text, firstMatch = Math.min(...terms.map(term => source.toLowerCase().indexOf(term)).filter(index => index >= 0));
    const start = Number.isFinite(firstMatch) ? Math.max(0, firstMatch - 45) : 0;
    const snippet = `${start ? '…' : ''}${source.slice(start, start + 170)}${source.length > start + 170 ? '…' : ''}`;
    results.push({ href: docHref(page.slug) + (section ? `#${section.id}` : ''), title: page.title, group: page.group, section: section?.title, snippet, score });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, 12);
}

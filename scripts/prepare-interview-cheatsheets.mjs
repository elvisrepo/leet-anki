import { readFile, writeFile } from 'node:fs/promises';

// Rebuild offline from pinned, MIT-licensed sources. Never run during app startup.
const base = new URL('../lib/reference/', import.meta.url);
const ids = 'array string hash-table recursion sorting-searching matrix linked-list queue stack interval tree graph heap trie dynamic-programming binary math geometry'.split(' ');
const labels = ['Array', 'String', 'Hash table', 'Recursion', 'Sorting and searching', 'Matrix', 'Linked list', 'Queue', 'Stack', 'Interval', 'Tree', 'Graph', 'Heap', 'Trie', 'Dynamic programming', 'Binary', 'Math', 'Geometry'];
const courses = await readFile(new URL('algorithms/AlgorithmCourses.md', base), 'utf8');
const license = await readFile(new URL('tech-interview-handbook-LICENSE.txt', base), 'utf8');
const guides = [];
for (const [index, id] of ids.entries()) {
  const raw = await readFile(new URL(`algorithms/${id}.md`, base), 'utf8');
  const title = raw.match(/^title: (.+)$/m)?.[1];
  if (!title) throw new Error(`Missing title: ${id}`);
  const article = raw.replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/<head>[\s\S]*?<\/head>/g, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^import .*$/gm, '').replace(/<AlgorithmCourses\s*\/>/g, () => courses)
    .replace(/<sup>(.*?)<\/sup>/g, (_, value) => ({ '2': '²', k: 'ᵏ', th: 'ᵗʰ' })[value] ?? `^(${value})`)
    .replace(/<code>(.*?)<\/code>/g, (_, code) => '`' + code.replaceAll('&#124;', '\\|').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&') + '`').trim();
  const sections = [];
  let fenced = false, current;
  const anchors = new Map();
  for (const line of article.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = !fenced && line.match(/^(#{2,3}) (.+)$/);
    if (heading) {
      const headingText = heading[2].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
      const baseAnchor = headingText.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
      const count = anchors.get(baseAnchor) ?? 0; anchors.set(baseAnchor, count + 1);
      current = { title: headingText, level: heading[1].length, anchor: baseAnchor + (count ? `-${count}` : ''), lines: [] };
      sections.push(current);
    } else if (current) current.lines.push(line);
    else if (line.trim()) throw new Error(`Unexpected text before first section: ${id}`);
  }
  if (!sections.length || fenced) throw new Error(`Invalid sections: ${id}`);
  guides.push({ id, label: labels[index], title, sourceUrl: `https://www.techinterviewhandbook.org/algorithms/${id}/`, sections: sections.map(({ lines, ...section }) => ({ ...section, body: lines.join('\n').trim() })) });
}
await writeFile(new URL('interview-cheatsheets.json', base), JSON.stringify({ revision: 'e1d28e8886c0b6ff3e50da991ce0e895134ddc59', author: 'Yangshun Tay', license, guides }, null, 2) + '\n');
console.log(`Prepared ${guides.length} complete algorithm cheatsheets.`);

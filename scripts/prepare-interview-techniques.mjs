import { readFile, writeFile } from 'node:fs/promises';

// Rebuild the bundled reference from the checked-in, MIT-licensed source.
// No network requests or preparation work is needed during app startup.
const base = new URL('../lib/reference/', import.meta.url);
const raw = await readFile(new URL('coding-interview-techniques.md', base), 'utf8');
const license = await readFile(new URL('tech-interview-handbook-LICENSE.txt', base), 'utf8');
const article = raw.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<head>[\s\S]*?<\/head>/g, '').replace(/^import .*;\s*$/gm, '').replace(/^<InDocAd\s*\/>\s*$/gm, '').trim();
const groups = [];
const techniques = [];
const overview = [];
let currentGroup;
let section;
let fenced = false;
for (const line of article.split('\n')) {
  if (line.startsWith('```')) fenced = !fenced;
  const group = !fenced && /^(#{2,3}) (How to .*)$/.exec(line);
  const technique = !fenced && /^(#{3,4}) (\d+\. .*)$/.exec(line);
  if (group) {
    section = undefined;
    if (group[2] === 'How to find solutions to coding interview problems' || group[1] === '###') {
      currentGroup = groups.length;
      groups.push({ title: group[2], intro: [] });
    } else {
      currentGroup = undefined;
      overview.push(line);
    }
  } else if (technique) {
    if (currentGroup === undefined) throw new Error('Technique has no group');
    const title = technique[2];
    section = { title, group: currentGroup, anchor: title.toLowerCase().replaceAll('/', '').replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-'), lines: [] };
    techniques.push(section);
  } else if (!fenced && line === '## Next Steps') {
    section = undefined;
    currentGroup = undefined;
    overview.push(line);
  } else if (section) section.lines.push(line);
  else if (currentGroup !== undefined) groups[currentGroup].intro.push(line);
  else overview.push(line);
}
if (techniques.length !== 11 || groups.length !== 3) throw new Error('Unexpected upstream article structure; review before updating.');
const result = {
  title: 'Top techniques to approach and solve coding interview questions',
  sourceUrl: 'https://www.techinterviewhandbook.org/coding-interview-techniques/',
  revision: 'e1d28e8886c0b6ff3e50da991ce0e895134ddc59',
  author: 'Yangshun Tay', license,
  overview: overview.join('\n').trim(),
  groups: groups.map(({ title, intro }) => ({ title, intro: intro.join('\n').trim() })),
  techniques: techniques.map(({ lines, ...item }) => ({ ...item, body: lines.join('\n').trim() })),
};
await writeFile(new URL('interview-techniques.json', base), JSON.stringify(result, null, 2) + '\n');
console.log(`Prepared ${result.techniques.length} complete coding interview techniques.`);

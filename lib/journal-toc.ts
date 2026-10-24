import { parseEmbed, type JournalBlock } from './journal';
import { journalPreviewText } from './journal-workspace';
import { noteOutline, type NoteHeading } from './notes-context';
export interface JournalTocHeading extends NoteHeading { children: JournalTocHeading[] }
export interface JournalTocBlock { id: string; title: string; type: JournalBlock['type']; headings: JournalTocHeading[] }
const languageNames: Record<string, string> = { plaintext: '', javascript: 'JavaScript', typescript: 'TypeScript', jsx: 'JSX', tsx: 'TSX', cpp: 'C++', csharp: 'C#', sql: 'SQL', html: 'HTML', css: 'CSS', json: 'JSON', yaml: 'YAML' };
const short = (text: string) => text.length > 120 ? `${text.slice(0, 119)}…` : text;
/** A stable entry for every block, using the existing Markdown heading parser. */
export function journalTableOfContents(blocks: JournalBlock[], problemTitles: ReadonlyMap<number, string> = new Map()): JournalTocBlock[] {
  const byBlock = new Map<string, NoteHeading[]>();
  for (const heading of noteOutline(blocks)) byBlock.set(heading.blockId, [...(byBlock.get(heading.blockId) ?? []), heading]);
  return blocks.map((block) => {
    const headings = byBlock.get(block.id) ?? [];
    const custom = block.title?.trim();
    let title = custom ?? '';
    if (!title) switch (block.type) {
      case 'text': title = headings[0]?.text || journalPreviewText(block.text.split(/\r?\n/).find((line) => line.trim()) ?? '') || 'Text block'; break;
      case 'board': title = 'Drawing'; break;
      case 'image': title = 'Image'; break;
      case 'code': {
        const language = languageNames[block.language] ?? (block.language.charAt(0).toUpperCase() + block.language.slice(1));
        title = language ? `${language} code` : 'Code'; break;
      }
      case 'embed': { const kind = parseEmbed(block.url)?.kind; title = kind === 'youtube' ? 'YouTube video' : kind === 'vimeo' ? 'Vimeo video' : 'Video'; break; }
      case 'problem': title = problemTitles.get(block.problemId) ?? `Problem #${block.problemId}`; break;
    }
    // The promoted first heading is represented by the block item, not repeated below it.
    const nested = headings[0]?.text === title ? headings.slice(1) : headings;
    const roots: JournalTocHeading[] = [], stack: JournalTocHeading[] = [];
    for (const heading of nested) {
      const item = { ...heading, children: [] };
      while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop();
      if (stack.length) stack[stack.length - 1].children.push(item); else roots.push(item);
      stack.push(item);
    }
    return { id: block.id, title: short(title), type: block.type, headings: roots };
  });
}

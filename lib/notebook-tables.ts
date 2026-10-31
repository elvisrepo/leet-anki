import type { Editor } from '@tiptap/core';
import { Table } from '@tiptap/extension-table';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

interface MarkdownState { write: (text: string) => void; ensureNewLine: () => void; closeBlock: (node: ProseMirrorNode) => void }
interface InlineParser { inline: { ruler: { before: (before: string, name: string, rule: (state: { src: string; pos: number; push: (type: string, tag: string, nesting: number) => { content: string } }, silent: boolean) => boolean) => void } } }
const registered = new WeakSet<object>();
/** Keep table edits in readable GFM, including tables whose first row uses ordinary cells. */
export const NotebookTable = Table.extend({
  addStorage() {
    return { markdown: {
      serialize: function (this: { editor: Editor }, state: MarkdownState, node: ProseMirrorNode) {
        const rows: string[][] = [];
        const occupied = new Map<number, Set<number>>();
        node.forEach((row, _offset, rowIndex) => {
          const cells: string[] = []; let column = 0;
          row.forEach(cell => {
            while (occupied.get(rowIndex)?.has(column)) { cells[column] = ''; column++; }
            const document = node.type.schema.topNodeType.create(null, cell.content);
            // Serialize marks/links with the same editor serializer, then keep line breaks inside the cell.
            const storage = this.editor.storage as unknown as { markdown: { serializer: { serialize: (node: ProseMirrorNode) => string } } };
            const markdown = storage.markdown.serializer.serialize(document);
            cells[column] = markdown.trim().replace(/\\\n/g, '<br>').replace(/\n/g, '<br>').replace(/(?<!\\)\|/g, '\\|');
            const colspan = Math.max(1, Math.min(100, Number(cell.attrs.colspan) || 1));
            const rowspan = Math.max(1, Math.min(100, Number(cell.attrs.rowspan) || 1));
            for (let r = rowIndex; r < rowIndex + rowspan; r++) for (let c = column; c < column + colspan; c++) {
              if (r === rowIndex && c === column) continue;
              const positions = occupied.get(r) ?? new Set<number>(); positions.add(c); occupied.set(r, positions);
              if (r === rowIndex) cells[c] = '';
            }
            column += colspan;
          });
          rows.push(cells);
        });
        const width = Math.max(1, ...rows.map(row => row.length), ...[...occupied.values()].flatMap(columns => [...columns].map(index => index + 1)));
        rows.forEach((row, index) => {
          state.write(`| ${Array.from({ length: width }, (_, column) => row[column] ?? '').join(' | ')} |`); state.ensureNewLine();
          if (!index) { state.write(`| ${Array(width).fill('---').join(' | ')} |`); state.ensureNewLine(); }
        });
        state.closeBlock(node);
      },
      parse: { setup: (parser: InlineParser) => {
        if (registered.has(parser)) return; registered.add(parser);
        parser.inline.ruler.before('escape', 'notebook-table-break', (state, silent) => {
          if (!state.src.startsWith('<br>', state.pos)) return false;
          if (!silent) state.push('html_inline', '', 0).content = '<br>';
          state.pos += 4; return true;
        });
      } },
    } };
  },
}).configure({ resizable: false });


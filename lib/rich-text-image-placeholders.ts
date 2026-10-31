import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
export const richImageUploads = new PluginKey<Map<string, number>>('richImageUploads');
export const RichImagePlaceholders = Extension.create({
  name: 'richImagePlaceholders',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: richImageUploads,
      state: {
        init: () => new Map<string, number>(),
        apply: (transaction, current) => {
          const next = new Map<string, number>();
          for (const [id, position] of current) { const mapped = transaction.mapping.mapResult(position, 1); if (!mapped.deleted) next.set(id, mapped.pos); }
          const change = transaction.getMeta(richImageUploads) as { add?: { id: string; position: number }; remove?: string } | undefined;
          if (change?.add) next.set(change.add.id, change.add.position);
          if (change?.remove) next.delete(change.remove);
          return next;
        },
      },
      props: { decorations: state => DecorationSet.create(state.doc, [...(richImageUploads.getState(state) ?? [])].map(([id, position]) => Decoration.widget(position, () => {
        const label = document.createElement('span'); label.textContent = ' Uploading image… '; label.className = 'rounded bg-accent/15 px-2 py-1 text-xs text-accent'; label.setAttribute('role', 'status'); return label;
      }, { key: id, side: 1 }))) },
    })];
  },
});

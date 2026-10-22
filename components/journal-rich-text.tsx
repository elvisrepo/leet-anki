'use client';

import { useEffect, useRef } from 'react';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { Markdown, type MarkdownStorage } from 'tiptap-markdown';
import { cn } from '@/lib/cn';

const PLACEHOLDER = 'Write what you did, what you learned, what to revisit…';

const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4, 5, 6] },
    underline: false,
    link: {
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
    },
  }),
  Placeholder.configure({ placeholder: PLACEHOLDER }),
  Image.configure({ allowBase64: false, inline: true }),
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Markdown.configure({
    html: false,
    tightLists: true,
    bulletListMarker: '-',
    linkify: true,
    breaks: false,
    transformPastedText: true,
    transformCopiedText: true,
  }),
];

function markdownOf(editor: Editor): string {
  const storage = editor.storage as unknown as { markdown: MarkdownStorage };
  return storage.markdown.getMarkdown();
}

function ToolbarButton({
  active,
  label,
  title,
  onClick,
}: {
  active?: boolean;
  label: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'cursor-pointer rounded px-2 py-1 text-[11px] transition-colors',
        active
          ? 'bg-white/15 text-white'
          : 'text-muted hover:bg-white/10 hover:text-slate-200',
      )}
    >
      {label}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      strike: editor.isActive('strike'),
      heading: editor.isActive('heading', { level: 2 }),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      blockquote: editor.isActive('blockquote'),
      code: editor.isActive('code'),
      link: editor.isActive('link'),
    }),
  });

  const setLink = () => {
    const previous = (editor.getAttributes('link').href as string | undefined) ?? '';
    const href = window.prompt('Link URL', previous || 'https://');
    if (href === null) return;
    const url = href.trim();
    if (!url) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };

  return (
    <div
      data-testid="journal-rich-text-toolbar"
      role="toolbar"
      aria-label="Text formatting"
      className="flex flex-wrap items-center gap-0.5 border-b border-panel-border bg-[#12141a] px-1.5 py-1"
    >
      <ToolbarButton
        active={state.bold}
        label="B"
        title="Bold"
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <ToolbarButton
        active={state.italic}
        label="I"
        title="Italic"
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <ToolbarButton
        active={state.strike}
        label="S"
        title="Strikethrough"
        onClick={() => editor.chain().focus().toggleStrike().run()}
      />
      <span className="mx-1 h-4 w-px bg-panel-border" />
      <ToolbarButton
        active={state.heading}
        label="H2"
        title="Heading 2"
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      />
      <ToolbarButton
        active={state.bulletList}
        label="• List"
        title="Bullet list"
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      />
      <ToolbarButton
        active={state.orderedList}
        label="1. List"
        title="Numbered list"
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      />
      <ToolbarButton
        active={state.blockquote}
        label="Quote"
        title="Blockquote"
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      />
      <span className="mx-1 h-4 w-px bg-panel-border" />
      <ToolbarButton
        active={state.code}
        label="Code"
        title="Inline code"
        onClick={() => editor.chain().focus().toggleCode().run()}
      />
      <ToolbarButton active={state.link} label="Link" title="Link" onClick={setLink} />
      <ToolbarButton
        label="Clear"
        title="Clear formatting"
        onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
      />
    </div>
  );
}

export function JournalRichText({
  value,
  onChange,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    extensions: EXTENSIONS,
    content: value,
    immediatelyRender: false,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: {
        class: 'journal-prose',
        'aria-label': 'Journal text block',
        spellcheck: 'true',
      },
    },
    onUpdate: ({ editor }) => onChangeRef.current(markdownOf(editor)),
  });

  return (
    <div
      data-testid="journal-rich-text"
      className="overflow-hidden rounded-lg border border-panel-border bg-[#0b0d12] focus-within:border-accent"
    >
      {editor ? (
        <Toolbar editor={editor} />
      ) : (
        <div className="h-[31px] border-b border-panel-border bg-[#12141a]" />
      )}
      <EditorContent editor={editor} />
    </div>
  );
}

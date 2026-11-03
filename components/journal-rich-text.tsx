'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRichTextImages } from './use-rich-text-images';
import { RichImagePlaceholders } from '@/lib/rich-text-image-placeholders';
import { richTextSlash, type RichBlockKind } from '@/lib/rich-text-slash';
import { useRouter } from 'next/navigation';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Callout, CollapsibleSection, unwrapNotebookContainer } from '@/lib/notebook-container-nodes';
import { CALLOUTS } from '@/lib/notebook-containers';
import { TextColor, TextHighlight } from '@/lib/text-color-marks';
import { TEXT_COLORS, type TextColorKind } from '@/lib/text-colors';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { NotebookTable } from '@/lib/notebook-tables';
import { TableKit } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { Markdown, type MarkdownStorage } from 'tiptap-markdown';
import { isMissingDocumentLink, MISSING_DOCUMENT_LABEL } from '@/lib/document-link-state';
import { cn } from '@/lib/cn';
import { wikiSuggestion } from '@/lib/wiki-suggestion';
import { useKnowledge, notifyKnowledgeChanged } from './knowledge-context';
import dynamic from 'next/dynamic';
const RecallContent = dynamic(() => import('./recall/content').then((m) => m.RecallContent));
import { KnowledgeMarkdown } from './knowledge-markdown';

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
  RichImagePlaceholders,
  Image.configure({ allowBase64: false, inline: true }),
  TableKit.configure({ table: false }),
  NotebookTable,
  Callout,
  CollapsibleSection,
  TextColor,
  TextHighlight,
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
  disabled = false,
}: {
  disabled?: boolean;
  active?: boolean;
  label: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'cursor-pointer rounded px-2 py-1 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        active
          ? 'bg-white/15 text-white'
          : 'text-muted hover:bg-white/10 hover:text-slate-200',
      )}
    >
      {label}
    </button>
  );
}

function Toolbar({ editor, recallTools = false, onImage, uploading }: { editor: Editor; recallTools?: boolean; onImage: () => void; uploading: boolean }) {
  const [tableTools, setTableTools] = useState(false);
  const [tableSize, setTableSize] = useState({ rows: 3, cols: 3 });
  const [sectionEditor, setSectionEditor] = useState<{ title: string; rename: boolean } | null>(null);
  const [calloutsOpen, setCalloutsOpen] = useState(false);
  const [palette, setPalette] = useState<TextColorKind | null>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      table: editor.isActive('table'),
      taskList: editor.isActive('taskList'),
      canDeleteRow: editor.can().deleteRow(),
      canDeleteColumn: editor.can().deleteColumn(),
      callout: editor.isActive('callout'),
      calloutKind: editor.getAttributes('callout').kind as string | undefined,
      section: editor.isActive('collapsibleSection'),
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      strike: editor.isActive('strike'),
      heading: editor.isActive('heading', { level: 2 }),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
      blockquote: editor.isActive('blockquote'),
      code: editor.isActive('code'),
      link: editor.isActive('link'),
      textColor: editor.getAttributes('textColor').color as string | undefined,
      highlight: editor.getAttributes('textHighlight').color as string | undefined,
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
      <ToolbarButton active={state.taskList} label="☑ Checklist" title="Checklist" onClick={() => editor.chain().focus().toggleTaskList().run()} />
      <ToolbarButton active={state.table || tableTools} label="Table ▾" title="Table tools" onClick={() => { setTableTools(before => !before); setPalette(null); setCalloutsOpen(false); }} />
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
      <ToolbarButton active={state.callout || calloutsOpen} label="Callout ▾" title="Callout styles" onClick={() => { setCalloutsOpen(before => !before); setPalette(null); }} />
      <ToolbarButton active={state.section} label={state.section ? 'Unwrap section' : 'Section'} title="Collapsible section" onClick={() => {
        if (state.section) { editor.chain().focus().command(unwrapNotebookContainer('collapsibleSection')).run(); return; }
        setSectionEditor({ title: 'Details', rename: false }); setPalette(null); setCalloutsOpen(false);
      }} />
      {state.section && <ToolbarButton label="Rename section" title="Rename section" onClick={() => {
        setSectionEditor({ title: editor.getAttributes('collapsibleSection').title || 'Details', rename: true }); setPalette(null); setCalloutsOpen(false);
      }} />}
      <ToolbarButton active={palette === 'text' || Boolean(state.textColor)} label="Text color ▾" title="Text color" onClick={() => setPalette(before => before === 'text' ? null : 'text')} />
      <ToolbarButton active={palette === 'highlight' || Boolean(state.highlight)} label="Highlight ▾" title="Highlight color" onClick={() => setPalette(before => before === 'highlight' ? null : 'highlight')} />
      {recallTools && <>
        <ToolbarButton label="Code block" title="Code block" onClick={() => editor.chain().focus().toggleCodeBlock().run()} />
        <ToolbarButton label="Cloze" title="Hide selected text (cloze)" onClick={() => {
          const { from, to } = editor.state.selection;
          const text = editor.state.doc.textBetween(from, to, ' ');
          const number = Math.max(0, ...[...markdownOf(editor).matchAll(/\{\{c(\d+)::/g)].map((m) => Number(m[1]))) + 1;
          editor.chain().focus().insertContent({ type: 'text', text: `{{c${Math.min(number, 99)}::${text || 'answer'}}}` }).run();
        }} />
        <ToolbarButton label="Math" title="Insert LaTeX formula" onClick={() => { const text = prompt('LaTeX formula (without dollar signs)', 'O(n \\log n)'); if (text) editor.chain().focus().insertContent({ type: 'text', text: `$${text}$` }).run(); }} />
      </>}
      <ToolbarButton label={uploading ? 'Uploading…' : 'Image'} title="Upload inline image" onClick={onImage} />
      <ToolbarButton
        label="Clear"
        title="Clear formatting"
        onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
      />
      {tableTools && <div role="group" aria-label="Table tools" className="mt-1 flex w-full flex-wrap items-center gap-1 border-t border-panel-border py-2">
        {state.table ? <>
          <ToolbarButton label="Row above" title="Insert row above" onClick={() => editor.chain().focus().addRowBefore().run()} />
          <ToolbarButton label="Row below" title="Insert row below" onClick={() => editor.chain().focus().addRowAfter().run()} />
          <ToolbarButton label="Column left" title="Insert column left" onClick={() => editor.chain().focus().addColumnBefore().run()} />
          <ToolbarButton label="Column right" title="Insert column right" onClick={() => editor.chain().focus().addColumnAfter().run()} />
          <ToolbarButton label="Delete row" title="Delete row" disabled={!state.canDeleteRow} onClick={() => editor.chain().focus().deleteRow().run()} />
          <ToolbarButton label="Delete column" title="Delete column" disabled={!state.canDeleteColumn} onClick={() => editor.chain().focus().deleteColumn().run()} />
          <ToolbarButton label="Delete table" title="Delete table" onClick={() => editor.chain().focus().deleteTable().run()} />
          <ToolbarButton label="Continue below" title="Continue below table" onClick={() => editor.chain().focus().command(({ state, commands }) => {
            const { $from } = state.selection;
            for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type.name === 'table') return commands.insertContentAt($from.after(depth), { type: 'paragraph' });
            return false;
          }).run()} />
        </> : <>
          <label className="flex items-center gap-1 px-1 text-[11px] text-muted">Rows<input aria-label="Table rows" type="number" min={2} max={12} value={tableSize.rows} onChange={event => setTableSize(before => ({ ...before, rows: Number(event.target.value) }))} className="w-14 rounded border border-panel-border bg-transparent px-1 py-1 text-white" /></label>
          <label className="flex items-center gap-1 px-1 text-[11px] text-muted">Columns<input aria-label="Table columns" type="number" min={1} max={8} value={tableSize.cols} onChange={event => setTableSize(before => ({ ...before, cols: Number(event.target.value) }))} className="w-14 rounded border border-panel-border bg-transparent px-1 py-1 text-white" /></label>
          <ToolbarButton label="Insert table" title="Insert table" disabled={!Number.isInteger(tableSize.rows) || tableSize.rows < 2 || tableSize.rows > 12 || !Number.isInteger(tableSize.cols) || tableSize.cols < 1 || tableSize.cols > 8} onClick={() => editor.chain().focus().insertTable({ ...tableSize, withHeaderRow: true }).run()} />
        </>}
        <ToolbarButton label="×" title="Close table tools" onClick={() => setTableTools(false)} />
        <span className="w-full px-1 text-[10px] text-muted">Tab / Shift+Tab move between cells. The first row is saved as the header.</span>
      </div>}
      {sectionEditor && <div role="group" aria-label="Section settings" className="mt-1 flex w-full flex-wrap items-center gap-2 border-t border-panel-border pt-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-[11px] text-muted">Title<input aria-label="Section title" autoFocus maxLength={160} value={sectionEditor.title} onChange={event => setSectionEditor({ ...sectionEditor, title: event.target.value })} onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); setSectionEditor(null); editor.commands.focus(); }
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.parentElement?.parentElement?.querySelector<HTMLButtonElement>('[aria-label="Save section"]')?.click(); }
        }} className="min-w-24 flex-1 rounded border border-panel-border bg-transparent px-2 py-1.5 text-xs text-white outline-none focus:border-accent" /></label>
        <ToolbarButton label={sectionEditor.rename ? 'Rename' : 'Add section'} title="Save section" onClick={() => {
          const title = sectionEditor.title.trim() || 'Details';
          if (sectionEditor.rename) editor.chain().focus().updateAttributes('collapsibleSection', { title }).run();
          else editor.chain().focus().wrapIn('collapsibleSection', { title }).run();
          setSectionEditor(null);
        }} />
        <ToolbarButton label="Cancel" title="Cancel section settings" onClick={() => { setSectionEditor(null); editor.commands.focus(); }} />
      </div>}
      {calloutsOpen && <div role="group" aria-label="Callout styles" className="mt-1 flex w-full flex-wrap items-center gap-1 border-t border-panel-border pt-2">
        {CALLOUTS.map(item => <button key={item.kind} type="button" aria-label={`${item.label} callout`} aria-pressed={state.callout && state.calloutKind === item.kind} onMouseDown={event => event.preventDefault()} onClick={() => {
          const chain = editor.chain().focus();
          if (state.callout) chain.updateAttributes('callout', { kind: item.kind }).run(); else chain.wrapIn('callout', { kind: item.kind }).run();
        }} className="cursor-pointer rounded border border-panel-border px-2 py-1 text-[11px] aria-pressed:bg-white/10" style={{ color: item.color }}>{item.label}</button>)}
        {state.callout && <ToolbarButton label="Remove callout" title="Remove callout" onClick={() => editor.chain().focus().command(unwrapNotebookContainer('callout')).run()} />}
        <ToolbarButton label="×" title="Close callout styles" onClick={() => setCalloutsOpen(false)} />
      </div>}
      {palette && <div role="group" aria-label={palette === 'text' ? 'Text colors' : 'Highlight colors'} className="mt-1 flex w-full flex-wrap items-center gap-2 border-t border-panel-border px-1 py-2">
        <span className="mr-1 text-[11px] text-muted">{palette === 'text' ? 'Text' : 'Highlight'}</span>
        {TEXT_COLORS.map(color => <button key={color.name} type="button" title={color.label} aria-label={`${color.label} ${palette === 'text' ? 'text' : 'highlight'}`} aria-pressed={(palette === 'text' ? state.textColor : state.highlight) === color.name} onMouseDown={event => event.preventDefault()} onClick={() => editor.chain().focus().setMark(palette === 'text' ? 'textColor' : 'textHighlight', { color: color.name }).run()} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-white/20 font-semibold aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-accent" style={palette === 'text' ? { color: color.text, backgroundColor: '#0b0d12' } : { color: '#111827', backgroundColor: color.highlight }}>A</button>)}
        <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => editor.chain().focus().unsetMark(palette === 'text' ? 'textColor' : 'textHighlight').run()} className="cursor-pointer rounded px-2 py-1 text-[11px] text-muted hover:text-white">{palette === 'text' ? 'Default text' : 'No highlight'}</button>
        <button type="button" aria-label="Close color palette" onClick={() => setPalette(null)} className="ml-auto cursor-pointer px-2 text-muted">×</button>
      </div>}
    </div>
  );
}

export function JournalRichText({
  value,
  onChange,
  autoFocus = false,
  onInsertBlock,
  recallTools = false,
  label = 'Rich text block',
  initialMode = 'write',
}: {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  onInsertBlock?: (kind: RichBlockKind) => boolean;
  recallTools?: boolean;
  label?: string;
  initialMode?: 'write' | 'markdown' | 'preview';
}) {
  const router = useRouter();
  const imageInput = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<(files: File[], position?: number) => void>(() => {});
  const [linkError, setLinkError] = useState('');
  const [mode, setMode] = useState<'write' | 'markdown' | 'preview'>(initialMode);
  const { documents, cursor: knowledgeCursor } = useKnowledge();
  const availableIds = useMemo(() => new Set(documents.map((doc) => doc.id)), [documents]);
  const catalogReady = Boolean(knowledgeCursor);
  const linkCatalog = useRef({ ids: availableIds, ready: catalogReady });
  useEffect(() => { linkCatalog.current = { ids: availableIds, ready: catalogReady }; }, [availableIds, catalogReady]);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    extensions: [...EXTENSIONS, ...(onInsertBlock ? [richTextSlash()] : []), wikiSuggestion(notifyKnowledgeChanged, setLinkError)],
    content: value,
    immediatelyRender: false,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter(file => file.type.startsWith('image/'));
        if (!files.length) return false;
        event.preventDefault(); event.stopPropagation(); uploadRef.current(files); return true;
      },
      handleDrop: (view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []).filter(file => file.type.startsWith('image/'));
        if (!files.length) return false;
        event.preventDefault(); event.stopPropagation(); uploadRef.current(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos); return true;
      },
      handleClick: (_view, _position, event) => {
        if (!event.ctrlKey && !event.metaKey) return false;
        const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
        const href = anchor?.getAttribute('href');
        if (!href || !/^\/(notes|journal|problems)\//.test(href)) return false;
        event.preventDefault();
        if (isMissingDocumentLink(href, linkCatalog.current.ids, linkCatalog.current.ready)) { setLinkError(MISSING_DOCUMENT_LABEL); return true; }
        router.push(href);
        return true;
      },
      attributes: {
        class: 'journal-prose',
        'aria-label': label,
        spellcheck: 'true',
      },
    },
    onUpdate: ({ editor }) => onChangeRef.current(markdownOf(editor)),
  });

  useEffect(() => {
    if (editor && onInsertBlock) editor.commands.setRichBlockHandlers(onInsertBlock, () => imageInput.current?.click());
  }, [editor, onInsertBlock]);
  const images = useRichTextImages(editor, () => { if (editor) onChangeRef.current(markdownOf(editor)); });
  useEffect(() => { uploadRef.current = images.upload; });
  useEffect(() => {
    if (editor && autoFocus && !editor.isFocused) editor.commands.focus();
  }, [editor, autoFocus]);

  useEffect(() => {
    editor?.commands.setWikiDocuments(documents, catalogReady);
  }, [editor, documents, catalogReady]);

  const switchMode = (next: typeof mode) => {
    if (images.pending) return;
    if (mode !== 'write' && next === 'write') editor?.commands.setContent(value, { emitUpdate: false });
    setMode(next);
  };

  return (
    <div data-testid="journal-rich-text" className="overflow-hidden rounded-lg border border-panel-border bg-[#0b0d12] focus-within:border-accent">
      <div className="flex flex-wrap items-center gap-1 border-b border-panel-border px-2 py-1 text-[11px]">
        {(['write', 'markdown', 'preview'] as const).map((item) => <button key={item} type="button" aria-pressed={mode === item} disabled={images.pending > 0} onClick={() => switchMode(item)} className={cn('cursor-pointer rounded px-2 py-1 capitalize', mode === item ? 'bg-accent/15 text-accent' : 'text-muted hover:text-white')}>{item}</button>)}
        <span className="ml-auto text-muted">{recallTools ? 'Markdown · $math$ · {{c1::cloze}}' : onInsertBlock ? '/ insert · [[link a note]]' : '[[link a note]]'}</span>
      </div>
      <input ref={imageInput} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,image/avif" aria-label="Choose inline images" className="hidden" onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) images.upload(files); }} />
      {images.pending > 0 && <p role="status" className="px-3 py-2 text-xs text-accent">Uploading {images.pending} image{images.pending === 1 ? '' : 's'}… Saving waits for the upload.</p>}
      {images.error && <p role="alert" className="px-3 py-2 text-xs text-rose-300">{images.error}</p>}
      {linkError && <p role="alert" className="px-3 py-2 text-xs text-rose-300">{linkError}</p>}
      <div hidden={mode !== 'write'}>
        {editor ? <Toolbar editor={editor} recallTools={recallTools} onImage={() => imageInput.current?.click()} uploading={images.pending > 0} /> : <div className="h-[31px] border-b border-panel-border bg-[#12141a]" />}
        <EditorContent editor={editor} />
      </div>
      {mode === 'markdown' && <div className="grid min-w-0 grid-cols-1 divide-y divide-panel-border xl:grid-cols-2 xl:divide-x xl:divide-y-0">
        <textarea aria-label="Markdown source" value={value} spellCheck={false} onChange={(event) => onChange(event.target.value)} className="min-h-52 w-full min-w-0 resize-y bg-transparent p-3 font-mono text-sm leading-relaxed text-slate-200 outline-none" />
        <div aria-label="Markdown live preview" className="journal-prose min-w-0 overflow-x-auto p-3">{recallTools ? <RecallContent value={value} format="markdown" /> : <KnowledgeMarkdown>{value}</KnowledgeMarkdown>}</div>
      </div>}
      {mode === 'preview' && <div className="journal-prose overflow-x-auto p-3">{recallTools ? <RecallContent value={value} format="markdown" /> : <KnowledgeMarkdown>{value}</KnowledgeMarkdown>}</div>}
    </div>
  );
}

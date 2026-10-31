# Notebook block editing

The shared block editor used by Notes, Journal editing, Study, Solution notes and behavioral stories now starts existing blocks in preview. `NotebookBlock` uses the existing read-only block renderer; editable Tiptap, Monaco and Excalidraw views mount only for deliberately opened blocks. Several blocks may be open at once. Journal's reading view retains its selected-block toolbar and between-block insertion controls.

Double-click a preview, use its Edit button, or press Enter while the block container is focused to edit. Explicitly adding a new block opens it for writing. Done saves and returns that block to preview. Merely moving focus does not close other edited blocks.

## Shift+Enter

The block container intercepts Shift+Enter before text/code editors process it. IME composition is excluded. The shortcut explicitly flushes the owning document through its existing autosave controller; there is no separate block-save table or API. The serialized Solution save path also returns an awaitable success result, including when another save is already in flight.

After a successful save, the current editor unmounts and its preview renders. The next block in current document order receives keyboard focus without being forced into edit mode; Enter or double-click opens it. If the next block is already being edited, its editor remains open. At the end of a document a new text block is opened, or a new code block preserving the current code language. The existing 200-block limit applies. Newly added empty blocks enter the normal document autosave flow.

If saving fails or a draft/conflict needs resolution, the current block remains open, the error remains visible, and navigation does not advance or append another block. A ref prevents repeated shortcut presses from creating duplicate blocks while a save is in flight. Shift+Enter never invokes Python execution; the existing Run button remains explicit.

## Monaco lifecycle

`NotebookCodeEditor` uses the same `loadMonaco` promise, self-hosted assets, theme, and editor worker as the solve editor. Basic syntax grammars cover the existing code-language picker, with aliases for C, JSX, TSX and Bash. The prepared runtime includes these grammars without loading JS/TS/HTML/CSS language-service workers. Grammar support is not a claim of full diagnostics for those languages.

Each open code block owns a separate model URI. Monaco editors, listeners, and models are disposed when their block closes. Python checks/completions reuse the existing Pyright adapter only for the focused Python block. Moving focus away disposes that service; model identity guards isolate providers from the solve editor and other blocks. The existing adapter's private worker document remains `file:///untitled`, while notebook model URIs uniquely end in `/untitled` to match the supported model selector.

The code editor supplies four-space indentation, bracket/quote closing, a context menu, search, a single consolidated toolbar, a taller drag-resizable editing area, native fullscreen, and an Auto suggestions preference. Language, Auto, fullscreen and Python Run share the toolbar; execution output appears below the editor. Fullscreen uses the browser Fullscreen API on the same mounted surface, preserving its model, selection and undo history. Returning to inline mode restores the resized height. Ctrl+Space remains available when automatic suggestions are off. Read mode uses highlight.js and keeps the Python Run panel. A failed Monaco asset load leaves a textarea fallback so content can still be edited.

Text editing similarly loads Tiptap on demand. Preview rendering is memoized to avoid re-highlighting unchanged code or re-parsing unchanged Markdown whenever another block changes. Focus retries handle delayed lazy editor initialization. Stored blocks, Markdown, code, asset references, autosave, conflict handling, and draft recovery keep their existing formats.

After editing `lib/monaco-editor.ts` during development, run `npm run prepare:python-language` and reload. Normal install/startup preparation rebuilds changed assets automatically. No remote editor dependency or runtime CDN was added.

## Verification

Pure navigation checks cover ordering, type/language continuation, aliases, and document limits. Browser checks cover preview defaults, isolated text/code editing, keyboard focus, Python completions/diagnostics, save-failure retention, retry, model disposal, and both Notes and Journal end-of-document insertion. Existing persistence checks run in disposable databases.

## Text colors and highlights

In a text block's Write toolbar, Text color and Highlight open independent seven-color palettes. Select text, choose a swatch, and save as usual; without a selection the choice applies to subsequent typing. Default text and No highlight remove only that mark, while Clear removes all formatting. The shared editor exposes the same controls in Notes, Journal, Study, Solutions, behavioral stories, and recall card fields.

`lib/text-color-marks.ts` defines two small Tiptap marks using the existing editor dependencies. Stored Markdown retains inline `<span data-text-color="blue">…</span>` and `<mark data-highlight-color="yellow">…</mark>` wrappers. The parser recognizes only these palette-constrained tokens while keeping general HTML disabled. Preview uses the same fixed palette through `rehypeTextColors`; it does not enable arbitrary HTML or user CSS. Fenced and inline code remain literal. Marks survive Write/Markdown/Preview switches and normal note saves, drafts, backups and Markdown export without a database migration.

Recall Markdown previews share the rendering path. Anki HTML export writes the palette's inline colors, and import recognizes these tagged spans/marks while discarding untrusted attributes and styles. This preserves formatting on app → Anki → app round trips; arbitrary imported Anki styling is not mapped to the palette.

## Callouts and collapsible sections

The shared text-block Write toolbar adds Callout styles (Note, Tip, Warning, Example, Mistake) and Section. Select one or more paragraphs, or place the cursor in a paragraph, to wrap that content. A section title is entered in an inline settings row, which works in the desktop shell without browser prompt dialogs. Rename section edits its title. Unwrap section and Remove callout remove the selected ancestor wrapper as a whole while preserving all body nodes, including nested containers.

Callouts use portable blockquote Markdown: `> [!WARNING]` followed by quoted content. Collapsible sections use `> [!DETAILS] Title` with a quoted body. Existing Markdown readers show them as readable blockquotes; the app renders styled callouts and native details/summary elements. These organize content within one text block; they do not fold separate neighboring journal blocks. Preview sections start collapsed and keep their open/closed state only while mounted. In Write they start open for editing. Clicking or double-clicking a Preview summary does not open the block editor.

`lib/notebook-container-nodes.ts` adds schema-defined Tiptap nodes and Markdown serialization, while `remarkNotebookContainers` renders the same markers in note and recall previews without enabling raw HTML. Titles are text, and callout kinds use a fixed allowlist. Links, lists, code and text colors inside bodies retain their existing behavior. Nested containers are supported. No database migration is needed: existing block saves, drafts, backups and Markdown exports carry the text as before. Recall HTML export/import preserves tagged containers for Anki round trips.

## Tables and checklists

The Write toolbar exposes Checklist and Table tools using the existing Tiptap extensions. Checklist converts the current paragraphs/list, supports nested items through the editor's list commands, and stores checked state as `- [x]` / `- [ ]`. Saved previews display read-only checks; enter Edit to change them. The same controls are available in recall card fields.

Table tools inserts a table with 2–12 rows (including its header) and 1–8 columns. When the cursor is inside a table, controls add/delete rows and columns, delete the table, or insert a paragraph below it. Tab/Shift+Tab navigate cells. Controls do not expose merging, header removal, or arbitrary cell layouts. The first row is treated as the Markdown header when saving, including after deleting the original header row.

`NotebookTable` overrides the old serializer's HTML fallback, which could omit unsupported tables while general HTML was disabled. It serializes table cells with the existing Markdown serializer and preserves cell text, marks and links. Paragraph/newline boundaries become allowlisted `<br>` tokens; pasted merged cells are normalized into an unmerged rectangular grid with the content retained once. This supports the app's Markdown storage without enabling general HTML. Complex cell block layouts are normalized to inline lines on save. No database migration or new dependency is needed.

Recall HTML export/import now preserves Markdown table structure and checked/unchecked checklist states. Exported checkbox inputs are forced to be disabled and only checkbox inputs are allowed. Import converts them back to task-list markers. Other input types and unsafe event attributes are removed. Existing source links and card schedules remain handled by the existing import/export code.

Regression checks cover table serialization after header-row changes, pipe escaping, cell line breaks, and table/checklist Anki round trips. The isolated desktop check exercises checking a task, filling a table, adding/removing rows and columns, deleting its original header, continuing below it, saving and reopening the resulting note.

## Rich text media and insertion commands

Text blocks are labeled **Rich text** while keeping their existing `type: 'text'` storage shape. Their Image toolbar button uploads one or more images into the current text flow. Pasting image files or dropping them inside Write does the same, without creating a second Image block. Standalone Image blocks remain available. PNG/JPEG/WebP/GIF/AVIF files use the existing 5 MB limit and asset endpoint; each batch accepts up to ten files. Images remain asset URLs in Markdown, with bytes in `journal_assets`, rather than base64 document text.

Upload widgets are transient ProseMirror decorations. Their insertion positions map through subsequent edits, so typing elsewhere during upload does not move the image to the new cursor. Deleting the insertion point cancels insertion with a visible error. Existing text is retained when an upload fails. Multiple files in a batch are processed in order. Switching Write/Markdown/Preview waits until uploads finish. The common autosave flush and explicit Done/Shift+Enter save wait for pending image insertions before taking the latest document snapshot; a browser close/reload during upload receives the normal unsaved-work warning. Recall card forms ask the user to finish uploads before saving.

A `/` at the start of a paragraph opens a filtered command menu. `/code` and `/drawing` insert the specialized block immediately below the current Rich text block; `/image` opens its inline image picker. Arrow keys/Enter choose an item, and Escape dismisses the menu. Inline code and code blocks do not trigger it. The command text is consumed only after successful neighboring block insertion, so a block limit or save-conflict rejection keeps it available. Code/drawing blocks continue to use Monaco/Excalidraw and their existing save paths.

Inline asset references are included in backup validation, restore ID remapping, and orphan-image cleanup across Journal, Notes, Solutions, Study and behavioral snapshots. Garbage collection conservatively retains asset URLs mentioned in text, including trashed documents; new uploads keep the existing 24-hour grace period. Backup remapping parses Markdown destinations and leaves code examples and remote URLs unchanged. No migration is needed. Pending-upload state remains in the browser session and is not a resumable binary-upload draft.

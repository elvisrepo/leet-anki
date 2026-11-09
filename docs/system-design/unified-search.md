# Unified search

Ctrl/Cmd+K opens the header search dialog. It searches saved content across notes,
journals, Study notes, topics and materials, PDF highlights and comments, catalog
problems, personal solutions, saved working code, recall cards, and learning
mistakes. A type selector narrows the results. Arrow keys select a result; Enter
opens it; Escape closes the dialog. Matches are highlighted as escaped React text.

The dialog requests results only while open, debounces typing, and aborts obsolete
requests. It shows up to 20 matches, or eight recent items for an empty query.
Refine the query or choose a type when more matches exist.

## Data and indexing

`lib/global-search-storage.ts` combines the persistent document index with bounded
SQL queries for materials, annotations, cards, mistakes, and working code. Exact
title matches rank first, followed by title prefixes, title substrings, and body
matches. Recency breaks ties. Queries treat `%`, `_`, and backslashes literally;
they use parameterized SQL. Responses include short snippets and locations, not
complete block documents or image bytes. The existing application access controls
also protect the search endpoint; responses use `Cache-Control: no-store`.

Document search reuses the incremental knowledge index. Each changed document
stores searchable text plus block IDs and their Unicode character offsets. This
lets SQL find the matching block without duplicating each block's text. Migrations
0035 and 0036 add these positions and a version marker. The next index flush
performs a one-time backfill under the existing index lock; later saves update
only changed documents. Run `npm run db:migrate` when installing these changes.

The knowledge graph retains its existing document types and explicit links.
Search-only materials, cards, highlights, mistakes, and working code do not add
graph nodes or connections.

## Opening results

- While solving a problem, Study notes results open a large read-only overlay.
  The selected block and matching text are highlighted and scrolled into view.
  Escape closes the preview and returns focus to the solving workspace without
  navigating or remounting its code editor or drawing. Open in pane pins the
  notebook as a Study reference pane (as a tab on narrow screens); Go to topic
  explicitly navigates to Study. The pinned document identity is saved per
  problem on this device and restored with the layout. Other search result types
  and Study notes opened outside Solve retain their normal navigation.
- Text and code inside a document open its matching block, scrolling and focusing
  it after the editor mounts. Solution and Study notes panes open as needed.
- Working code opens the existing Solve code pane, including when it was hidden.
- Recall cards open Browse with the selected card. Mistakes open the problem with
  the selected mistake, including resolved entries. Exact ID queries avoid the
  ordinary list limit hiding an older result. A Show all link restores the list.
- PDF highlights open their material, chapter, recorded page, and highlight.
- Material results use their saved chapter, PDF page, or YouTube playback position.

Navigation does not edit blocks, grade cards, resolve mistakes, run code, or start
a recording or timer. Reopening the same result can focus it again.

The preview requests one notebook on demand from
`/api/knowledge/study-reference?id=study:<unit-id>`. This read-only endpoint
returns the existing block types and referenced problem cards, uses the app's
access control, excludes deleted notebooks/materials/topics, and sends
`Cache-Control: no-store`. Reading a preview does not change Study progress.
The preview uses the existing notebook renderer; it does not expose a second
editable copy of the notes. Load failures offer a retry without leaving Solve.

## Scope and verification

Search covers saved text and metadata. It does not extract unhighlighted PDF text,
transcribe videos, inspect drawings, or search unsaved browser drafts. Trashed
documents, materials, and chapters are excluded. Recall cards remain independent
records when their source note is trashed; resolved mistakes remain searchable.

Unit and disposable-database tests cover type filters, literal searches, bounded
responses, Unicode block locations, edits, Trash, PDF pages, and saved video
positions. The Electron smoke test uses a disposable profile to exercise Ctrl+K,
keyboard selection, opening a hidden code pane, and focusing an exact recall card.

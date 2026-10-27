# Journal workspace

Implemented on 2026-10-24 using the existing journal block editor, PostgreSQL, shared knowledge catalog, and indexed content search.

## Organization and navigation

The shared `/journal` layout keeps the navigation sidebar and day-grouped timeline mounted while entries change. Entry URLs remain `/journal/<id>`, preserving existing wiki links and backlinks. The sidebar offers All entries, Today, Pinned, tags, and a collapsible calendar. Scope, tag, date, and content search filters combine; moving the calendar between months changes its display without silently changing the active date filter.

Selecting an entry displays it in the adjacent reading/editing pane. At widths below 1024 px, browsing and the selected entry occupy separate screens, with an Entries back link. Session storage remembers filters, the calendar month, and the last selected entry. Returning to `/journal` resumes that entry if it still exists. `/journal?browse=1` explicitly opens the list and prevents automatic resumption.

An optional context sidebar provides connections, a block-based table of contents, and a local graph. It uses the existing Markdown heading parser, document links, React Flow graph, and D3 layout. Below 1536 px it opens in a native modal dialog with Escape, focus restoration, and background scroll locking. Tags organize and filter entries; they do not create graph edges.

## Table of contents

Open **Context → Contents** for a live entry for every block, in document order. Text blocks use their first Markdown heading or first nonempty line; drawings, images, code, videos, and problem cards use useful defaults, including the linked problem's title. Root items are numbered so repeated block types remain distinguishable.

Additional text headings are nested according to heading levels, using the existing Markdown parser. A first heading promoted to the block label is not repeated. A distinct custom title keeps all headings underneath it. Code fences are not treated as headings.

In Edit mode, each block has an optional title field (up to 120 characters). Titles are stored as `block.title` in existing JSON, preserved by block validation and JSON backups, and included in the shared search index. Older blocks without titles retain automatic labels; no database migration is required. Custom titles also appear in the reading view.

Contents update as titles, text, order, or block membership change. Selecting a block or heading scrolls to it, focuses it, and briefly highlights the destination. In rich-text editing mode a heading jump also positions the caret in that heading. On mobile the context dialog closes before focus moves to the destination; reduced-motion preferences disable animated scrolling. The desktop context sidebar stays visible while scrolling and scrolls its own contents when long.

## Persistence and saving

Migration `0019` adds `journal_entries.tags` (text array, default empty) and `journal_entries.pinned` (boolean, default false). These fields are part of the journal record, not browser preferences. Tags reuse normalization and suggestions from notes and problem patterns, and are included in the shared link/search index.

Organization updates save tags and pins independently from content. Body saves are debounced by 900 ms and serialized, so an older in-flight request cannot finish after a newer body save. Navigation and page visibility changes flush pending edits. Save failures retain the pending revision and show an explicit retry action. As with other web editors, closing the browser before a save finishes can still lose unsaved edits.

Successful mutations publish small browser events that update the timeline without reloading all entry content. Creation/deletion revalidate the shared layout so its summary list includes the change. Opening the context sidebar preserves the editor instance.

## Search, summaries, and backups

Search reuses `/api/knowledge/search`, including saved text, code, title, and tags. It is debounced and cancels stale requests. Results are restricted to journals and intersected with the active scope, tag, and date filters.

Timeline queries select lightweight metadata, block counts, and a short text preview directly in PostgreSQL. They do not transfer full block arrays or embedded drawing/image data. The selected entry loads its own full blocks. Initial timeline loading still scales with the number of entries; pagination would be a separate improvement for very large collections.

JSON backups include tags and pins. Older backups without those fields remain valid and import entries as untagged/unpinned. Existing block, image, and drawing persistence remains unchanged.

## Main sources

- [Shared layout](../../app/journal/layout.tsx) and [workspace](../../components/journal-workspace.tsx)
- [Entry editor and autosave](../../components/journal-entry-view.tsx)
- [Contents model](../../lib/journal-toc.ts), [contents navigation](../../components/journal-toc.tsx), [context sidebar](../../components/journal-context.tsx) and [calendar](../../components/journal-browser.tsx)
- [Filtering](../../lib/journal-workspace.ts) and [session preferences](../../components/use-journal-preferences.ts)
- [Organization action](../../app/journal/actions.ts), [queries](../../lib/queries.ts), and [backup validation](../../lib/backup.ts)

## Between-block insertion

The before/after insert bar exposes every supported block type: Code, Text, Drawing, Image, Problem, and Video. On narrow screens a single Add block control opens a native modal with the same six choices. Drawing, text and code create their existing block shapes directly. Image reuses the shared asset upload action and limits. Problem uses the shared catalog search and immediately registers the selected card for rendering. Video validates the existing YouTube/Vimeo embed formats. Completed blocks are inserted relative to the selected anchor, preserving current order and the document block limit, then opened for editing. Search responses are canceled logically when their query/modal changes; closing the picker cancels pending image insertion. No new storage format or endpoint is introduced.

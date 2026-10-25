# Obsidian-like notes and links

Implementation reference as of 2026-10-24. This describes the existing application, including the incremental indexing optimizations below. The previous performance assessment is retained as historical context.

## Implementation overview

The notes feature extends the application's existing journal editor and PostgreSQL persistence. Standalone notes, journal entries, problem solutions, and catalog problems participate in a shared document catalog. Their content stays in its original tables rather than being copied into a separate notes service.

| Responsibility | Implementation |
| --- | --- |
| Standalone notes | `knowledge_notes`: stable IDs, title, folder path, tags, JSON blocks, and timestamps |
| Folders | `knowledge_folders`: folder paths; these are application metadata, not filesystem directories |
| Journal entries and solutions | Existing `journal_entries` and `problem_solution_notes` records |
| Separate image blocks | Binary data in `journal_assets`; image blocks store asset IDs |
| Images inside drawings | Excalidraw `files` map with base64 data URLs, embedded in the block’s `scene` JSON alongside its `elements` |
| Rich text | Tiptap/ProseMirror with Markdown serialization and the existing journal block editor |
| Document discovery | A persistent derived index provides document metadata, outgoing references, and unresolved references; bodies remain in their source tables |
| Search | PostgreSQL substring search over cached normalized text, accelerated by a `pg_trgm` GIN index |
| Autocomplete | Browser-side filtering of lightweight document metadata |
| Backlinks | Derived by finding documents whose outgoing references contain the current document ID |
| Graph | React Flow renders nodes and edges; D3 Force calculates positions |

Notes are stored in the database, not as `.md` files in an Obsidian vault. Text blocks contain Markdown, while drawings, images, runnable code, videos, and problem cards use their own block structures. JSON backups and database dumps include note content; JSON backups include image bytes as base64.

The Notes landing pane presents pinned and recently edited standalone notes; explicit explorer searches/type/folder/tag filters also apply to that pane. It reads the existing indexed document metadata, without fetching every note's blocks. Mobile opens with the explorer collapsed so recent work appears immediately.

Migration `0023` adds `knowledge_note_pins`, keyed by the stable note ID with cascading deletion. Pinning is independent of note content, timestamps, tags, and the reference index. Pins are saved through a dedicated server action and read with the Notes route. Portable exports include an optional boolean `knowledgeNotes[].pinned`; restores rebuild pins transactionally. Older notes without this field restore as unpinned, and older backups without a notes section leave existing notes and pins intact.

Image cleanup protects uploads for 24 hours using `journal_assets.created_at`. Uploading bytes and autosaving their block reference are separate requests, so an image can temporarily have no document reference. A cleanup pass deletes only images older than this grace period that have no references in journals, knowledge notes, problem solutions, or study units. Referenced images never expire; abandoned uploads become eligible on a later cleanup pass. This protects the upload/autosave gap, but does not provide indefinite storage for unsaved drafts.

## Link lifecycle

1. Typing `[[` opens Tiptap's suggestion interface over the shared document catalog. Selecting text and typing `[[` surrounds the selection with closing brackets while retaining its content and formatting.
2. Selecting a suggestion inserts a Markdown-compatible internal link. A resolved standalone note uses a URL such as `/notes/<stable-id>`.
3. Pressing Space immediately after `[[Title]]` resolves the existing document or creates a note when needed, then replaces the marker with a link. `[[Title|display text]]` supports an alternate label.
4. Note creation is asynchronous. The space is inserted immediately, and pending replacement ranges are mapped through subsequent editor transactions. A failed request preserves the original text; an edited or removed marker is not overwritten by a late response.
5. Concurrent Space-completion requests reuse pending client requests and use a PostgreSQL transaction/advisory lock when creating a missing note, reducing duplicate creation for the same title.
6. Ctrl/Cmd-click follows a resolved internal link while editing. Preview links can also be followed normally.
7. Saved references are parsed from Markdown. Code, escaped wiki syntax, and existing link labels are not interpreted as additional wiki references. Resolved references use stable URLs so renaming a note preserves them; creation and rename operations also pin previously resolvable wiki references.

The graph and Connections panel use these references. An explicit A → B link gives B a backlink automatically; a separately authored B → A link is not required. Reciprocal authored links share one visual graph edge. Inserted problem cards also count as explicit references.

## Tags and graph visibility

- Journal entries support persistent tags and pins in the [journal workspace](journal-workspace.md). Journal tags also participate in shared search, autocomplete suggestions, and Related matching.
- Problem pattern tags are available for filtering and note tag suggestions. Solutions inherit their problem's pattern tags when the catalog is built.
- Shared tags do not create graph edges. Related documents are suggestions based on shared tags/patterns and exclude documents already directly connected to the current note.
- Unlinked catalog problems are hidden from the graph by default. **Show all problems** includes them; **Hide isolated nodes** removes documents without a visible connection.
- Solutions do not receive automatic graph edges to their parent problems. Add an explicit link or problem card when that connection should appear.
- A local graph includes the current document and its directly incoming/outgoing neighbors. The global graph uses the catalog and active filters.

## Notes workspace and saving

The workspace has a document explorer, an editor, and a resizable/collapsible context sidebar. The sidebar offers Connections, Graph, Outline, Properties, and Related. On narrow screens it becomes a modal drawer.

The editor and Properties tab share one note-state provider and one serialized save queue. Saves are debounced by 900 ms, and later edits are saved after an in-flight save rather than being overwritten by an older request. Switching sidebar tabs does not remount the editor. Outline headings and the current document's sidebar graph references are derived from live editor state.

Standalone notes use `lib/note-autosave.ts` with the existing `idb-keyval` integration. Edits immediately queue a complete local snapshot (title, folder, tags, and blocks) in IndexedDB `leetanki-note-drafts` / `notes`, while server saves remain debounced by 900 ms. Queued local writes coalesce, server writes serialize within the tab, and a successful acknowledgement removes only the matching draft revision. Failed responses and thrown requests retain the latest pending snapshot and expose Retry. Retry waits for an existing in-flight request instead of submitting a duplicate. Storage failures warn the user to keep the page open; an unread recovery copy is preserved rather than overwritten after a read failure.

A sessionStorage tab identifier keeps ordinary tabs' recovery copies separate and stable across reload. Reopening a note offers Restore draft or Use saved note; the recovered document is held locally until Save recovered draft or another edit. Hiding the page, navigating away, or reconnecting does not implicitly save a held recovery. Regular pending edits attempt a flush on visibility/pagehide/reconnection, and pending changes trigger the browser's leave warning. Intentional deletion waits for the current save and removes this tab's draft after the server deletes the note. Linked problem-card metadata is fetched again when recovering a draft.

Journal entries now reuse the same generic `DocumentAutosave` engine, keeping existing standalone note keys and payloads compatible. Journal draft keys use a separate `journal:<entry-id>:<tab-id>` namespace. Their snapshots contain title, date identity, complete blocks, tags, and pin state. Title/body and organization save together in one database update; older body-only callers preserve existing tags/pin state. Successful acknowledgements update the journal timeline, preview, and knowledge catalog. Recovery offers Restore draft or Use saved entry and follows the same held-recovery, retry, storage warning, and deletion cleanup rules as notes.

Local drafts are not server backups or cross-device sync. Clearing browser storage, losing sessionStorage identity, or closing before an IndexedDB write commits can prevent recovery. Complete Excalidraw files are embedded in the local block snapshot; separate image blocks retain database asset IDs and still depend on the upload asset's 24-hour grace period if never attached by a successful save. This covers standalone notes, journals, and Study chapter/lesson notes. Study uses `study:<unit-id>:<tab-id>` draft keys and saves blocks and tags together through the same controller. Reading positions and PDF annotations keep their separate save paths. Standalone Notes, Journal, and Study notes also check versions on the server; reading positions and annotations remain independent.

Sidebar width and collapsed state are stored in browser localStorage. They are UI preferences rather than note content.

## Drawing images and persistence

Excalidraw image elements contain a `fileId`; the corresponding `scene.files[fileId]` contains the image MIME type, base64 data URL, and file metadata. All drawing editors now save both `elements` and `files`, and all readers, history previews, and sketch-loading paths restore both. File-only changes also count as edits. The integration uses Excalidraw's native `onChange` and `initialData` APIs.

The complete scene lives in PostgreSQL JSON: inside note/journal/solution blocks, in a problem's design board, or in an attempt snapshot. Excalidraw images do not use `journal_assets`. The browser decodes their data URLs into images on load. Base64 is an encoding of the image file bytes, adding roughly one-third storage overhead; it is not a separate copy of uncompressed pixels.

JSON exports/restores preserve the complete scene, including embedded image data; database dumps include it as well. The existing 4 MB serialized board limit and 10 MB entry limit still apply. Next.js Server Actions accept up to 12 MB of request data so the transport can carry these documents and encoding overhead. Saves beyond domain limits report an error rather than trimming images.

Older element-only scenes still load. Image bytes omitted by the previous integration cannot be reconstructed from a file ID. This fix prevents that omission for subsequent saves; it does not recover already missing image data.

The coding and system-design workspace boards use a shared durable autosave controller (`lib/board-autosave.ts`). Each edit queues a browser draft in IndexedDB (`leetanki-drafts`, `boards`, keyed by problem and tab identity) through `idb-keyval`, including embedded image files. Server saves remain debounced by 1.5 seconds. Failed or rejected requests retain the latest snapshot and expose Retry; clearing the board and loading attempt sketches follow the same path. An older acknowledgement cannot clear a newer draft, and server writes are serialized per board within the browser tab. On returning, the canvas restores an unsaved draft and offers Save now; automatic events do not submit that recovery until an explicit save or edit. Hiding/leaving the page attempts a flush of active edits, reconnecting retries pending work, and closing with pending work triggers the browser's leave warning.

Browser drafts supplement PostgreSQL; they are not part of server backups or synchronized between devices. Clearing site data removes them, and a browser crash before the IndexedDB write commits can still lose the last edit. Storage failures display a warning to keep the page open until the server save succeeds. Journal/note/study block autosave is separate from this workspace-board controller; standalone Notes, Journal, Study notes, and workspace boards detect stale saves.

## Incremental indexing and refreshes

Implemented on 2026-10-24, using PostgreSQL and Drizzle already present in the application. PostgreSQL's `pg_trgm` extension supplies the substring search index; no separate search service is needed.

- `knowledge_document_index` caches each document's metadata, extracted searchable text, parsed references, reference lookup keys, and resolved connections. Note, journal, solution, and problem bodies remain authoritative in their original tables.
- Saves flush changed documents into the index before returning. Database triggers enqueue source mutations in `knowledge_index_dirty`, covering imports, seeds, and direct database edits as well. Reads drain any outstanding queue as a fallback. The migration queues existing documents for a one-time backfill.
- Indexing reads block bodies only for dirty document IDs. Creation, rename, deletion, and title ambiguity changes re-resolve affected sources using their cached references. A GIN index over reference keys locates those dependents. Wiki-link pinning reads only candidate source bodies rather than scanning all documents.
- The queue carries a generation number, so an overlapping edit is not lost when a worker finishes. An advisory transaction lock serializes index publication. Revisions are published in commit order and the catalog snapshot uses a repeatable-read transaction.
- `/api/knowledge?after=<cursor>` returns only changed document metadata and deleted IDs. Cursors contain an index epoch and revision; invalid or incompatible cursors cause a full metadata snapshot. Deletion tombstones let existing clients remove documents. Unchanged browser document objects are retained.
- The Notes page seeds the shared browser provider from its server-rendered snapshot, avoiding a duplicate initial catalog fetch. Refreshes share one request loop and coalesce further invalidations. Routine note autosaves no longer revalidate the entire Notes layout.
- `/api/knowledge/search?q=...` searches cached normalized title, content, code, and tag text. It preserves case-insensitive substring matching and treats `%` and `_` literally. Search is debounced by 150 ms and stale requests are aborted. Full document text is excluded from browser catalog responses.
- D3 layout is memoized by sorted visible node IDs and undirected connection pairs. Text, titles, tags, focus styling, document ordering, and reciprocal-arrow changes do not rerun the simulation. Metadata can still update labels and styling. The React Flow instance retains its viewport until visible connectivity changes.

The graph remains lazy-loaded and uses explicit references rather than tags. The editor's existing 900 ms autosave, serialized save queue, block types, and sidebar behavior remain in place.

### Scope and limits

Initial metadata loading still scales with the number of documents. Backlinks, autocomplete, and graph filtering use this lightweight browser catalog. The graph simulation still runs on the main thread when visible nodes or connections change; very large graphs may eventually need a worker or different rendering strategy. Short substring queries may use a sequential scan when PostgreSQL cannot use selective trigrams. Deletion tombstones are retained, so cursor-safe pruning would be separate future work.

JSON backups contain source documents rather than the derived index. Import writes enqueue changes and rebuild affected index rows; database dumps include the index and queue. Applying migration `0018` requires permission to enable `pg_trgm` on the database.

Validation covers incremental deltas, unchanged revisions, literal substring search, unresolved/ambiguous link resolution, deletion tombstones, inherited problem tags, concurrent flushes, and backup restores in an isolated database. Browser checks also cover the existing desktop and mobile sidebar behavior. A focused local check verified that an autosave returned only the edited document (392 bytes in that fixture), content search found the new body text, text edits preserved graph positions and zoom, and a new connection updated the graph. These observations are correctness checks, not large-collection performance benchmarks.

## Performance assessment from the previous response

The following preserves the explanation given in the conversation **before the optimizations above**. The timing is a single local observation from 2026-10-24, not a production or large-collection benchmark. Source links have been made relative for this document.

We built it on our existing **Tiptap editor and PostgreSQL database**. It adds some overhead, but the current dataset is small. There are also a few areas we should optimize as it grows.

| Part | How it works |
| --- | --- |
| Notes | Structured blocks in PostgreSQL; text blocks contain Markdown. |
| `[[links]]` | Small Tiptap plugins handle wrapping, autocomplete, and Space completion. Links resolve to stable internal URLs. |
| Backlinks | We parse document references and find which documents link to the current one. |
| Graph | React Flow renders the connections; D3 calculates node positions. |
| Sidebar | Shares the editor’s state and save queue, so opening tabs doesn’t create another editor. |

**What keeps it reasonably light:**

- Autocomplete searches the loaded catalog locally.
- Ordinary typing doesn’t send a request for every character.
- Autosave waits roughly one second after editing pauses.
- The graph is lazy-loaded when opened.
- Image bytes aren’t included in the document catalog.

I checked the current catalog request: **164 documents, about 39 KB, returned in approximately 24 ms locally.** That’s encouraging, though typing and graph performance need separate profiling.

**The main performance weaknesses are:**

1. **Full catalog refreshes.** Loading or refreshing connections reads all notes, journals, and solutions and reparses their links. Saves trigger another catalog refresh. This will become more expensive with lots of long documents. See [knowledge-queries.ts](../../lib/knowledge-queries.ts).
2. **Graph recalculation while editing.** With Graph open, live edits can rerun its 180-step layout calculation on the browser’s main thread. That could cause typing stutter in a large graph. See [knowledge-graph.tsx](../../components/knowledge-graph.tsx).

The next useful optimizations would be **updating only changed documents, storing a link/search index when saving, and recalculating the graph only when its connections change**. Those would improve efficiency without changing how you use notes.

## Source references

| Responsibility | Source |
| --- | --- |
| Storage schema | [lib/db/schema.ts](../../lib/db/schema.ts) |
| Catalog, reference normalization, and rename/create pinning | [lib/knowledge-queries.ts](../../lib/knowledge-queries.ts) |
| Persistent index, incremental publication, and search | [lib/knowledge-index.ts](../../lib/knowledge-index.ts), [lib/knowledge-index-model.ts](../../lib/knowledge-index-model.ts) |
| Markdown reference parsing and resolution | [lib/knowledge.ts](../../lib/knowledge.ts) |
| Note/folder mutations and Space-completion resolution | [app/notes/actions.ts](../../app/notes/actions.ts) |
| Selection wrapping and asynchronous Space completion | [lib/wiki-selection.ts](../../lib/wiki-selection.ts), [lib/wiki-space.ts](../../lib/wiki-space.ts) |
| Tiptap suggestions | [lib/wiki-suggestion.ts](../../lib/wiki-suggestion.ts) |
| Shared catalog loading and refresh events | [components/knowledge-context.tsx](../../components/knowledge-context.tsx), [app/api/knowledge/route.ts](../../app/api/knowledge/route.ts) |
| Shared note state and autosave | [components/note-document-context.tsx](../../components/note-document-context.tsx) |
| Workspace and context sidebar | [components/notes-workspace.tsx](../../components/notes-workspace.tsx), [components/notes-context-sidebar.tsx](../../components/notes-context-sidebar.tsx) |
| Graph selection, rendering, and layout | [lib/knowledge-graph.ts](../../lib/knowledge-graph.ts), [components/knowledge-graph.tsx](../../components/knowledge-graph.tsx) |
| Backup validation and persistence | [lib/backup.ts](../../lib/backup.ts), [lib/queries.ts](../../lib/queries.ts) |


## Standalone Notes: conflicting edits

Every loaded note includes a PostgreSQL content fingerprint covering its title, folder, tags, blocks, and precise update timestamp. The existing PostgreSQL `md5` function supplies this opaque equality token; it is not a security credential. No schema migration or extra dependency is required. `saveNote` compares the expected version in the same SQL UPDATE that writes the snapshot. Racing requests from the same base version cannot both replace the note. Folder renames and wiki-link normalization also change the fingerprint even when they leave `updated_at` unchanged. Title changes preserve wiki references only after the conditional save succeeds, using the document headers from before the rename.

Successful responses return the new version. The autosave controller advances queued edits only to its own acknowledged version and persists that base locally before attempting another save. A missing version (including an older browser draft), changed version, or deleted note returns a conflict. Server retries stop while local edits continue to be retained. Network failures retain the ordinary Retry behavior; a lost success response can conservatively surface as a conflict on retry.

The editor offers **Load latest saved version**, which explicitly replaces the browser draft, and **Keep my draft as a copy**, which creates a separate note for comparison and manual merging. Copy requests use a client-generated identity so retrying a lost response does not create another copy. Editing the draft starts a new copy identity. The original saved note is never overwritten by this recovery path. Loading a deleted note retains the draft and offers the copy path. Explicit restore/load-latest choices remount the block editors so text, code, and drawings display the chosen snapshot even when block IDs are unchanged. Neither automatic merging nor force-overwrite is provided.

Where Web Locks are available, each open Notes editor claims its draft key. Duplicating a browser tab clones sessionStorage; a second live claimant gets a fresh tab identity so both drafts remain independent. Reload keeps the original tab identity. Browsers without Web Locks keep the existing sessionStorage behavior; the server version check still protects saved content.

Validation covers simultaneous database writers, stale and missing versions, subsequent saves, folder moves, self-link renames, deleted notes, idempotent copies, queued version advancement, retained drafts after conflicts, and duplicated tab identities. Journal and Study notes use the conflict handling described below.

## Journal: conflicting edits

Journal entries reuse the shared autosave controller and conflict choices. Their PostgreSQL fingerprint includes date, title, tags, pin state, blocks, and precise update timestamp. The editor sends its expected version to `saveEntry`; the same SQL UPDATE that saves the complete snapshot checks it. Successful saves return the next version for subsequent and queued edits. A stale/missing version or deleted entry pauses server writes while local edits remain recoverable. Older browser drafts without a version are kept and offered the same resolution choices.

**Load latest saved version** refreshes content, date, tags, pin state, linked problem cards, and the journal timeline. Block editors remount only on explicit restore/replacement so existing block IDs do not keep stale editor state. **Keep my draft as a copy** creates a separate entry on the draft's date, preserving blocks, tags, and pin state. It first reserves an ID from the existing PostgreSQL sequence, then inserts that ID without replacing an existing row. Retries use the same ID and check the stored snapshot structurally; changed or unrelated rows are never claimed as the copy. A lost reservation response only leaves an unused sequence value. Editing again starts a new reservation. No schema migration is needed.

Duplicated Journal tabs claim their draft keys through the same Web Locks helper used by Notes. Quick journal additions also compare versions and retry against the latest snapshot rather than replacing concurrent work. The older body-only persistence helper remains available to internal callers; editor server actions require a version. Organization-only updates leave content alone and invalidate a stale editor's version. Intentional deletion remains an explicit user action.

Validation includes simultaneous writers, metadata and link changes, missing versions, deleted entries, quick additions, reserved-copy retries and collisions, independent duplicated-tab drafts, and both conflict choices in the browser. Study notes use the content-specific check described below.

## Study notes: conflicting edits

Chapter and lesson notes now send their base version through `saveStudyNote`. `saveStudyBlocks` checks it in the SQL UPDATE that writes blocks and tags together. Its fingerprint covers blocks, tags, and the lifecycle revision used by Trash/restore: opening a chapter, moving pages, playback position, completion, and other source settings must not invalidate note edits. Study's `updated_at` also measures reading recency, so it deliberately does not participate in this version. Identical note content within the same lifecycle has the same version; Trash/restore advances the lifecycle so stale tabs cannot overwrite a restored chapter.

The shared controller retains local edits and pauses server retries on stale/missing versions or deleted notes. Successful responses advance queued drafts to the acknowledged version. Study also claims per-tab draft keys with Web Locks, including duplicated tabs. **Load latest saved version** updates blocks, tags, problem cards, and the live context sidebar, and remounts block editors so existing IDs do not retain stale content. Chapter navigation waits while recovery, resolution, or a failed save is pending.

**Keep my draft as a copy** reuses the existing standalone Notes copy action. The UI states that the copy opens in Notes. It preserves blocks (including code, drawing files, and source citations) and tags without modifying the book/course, PDF, progress, or annotations. This also rescues a draft after its chapter or entire material has been deleted. Retries use the same copy identity until another edit. No schema migration or dependency is required.

Validation includes simultaneous Study writers, unchanged versions during reading/progress updates, stale and missing versions, link rewrites, deleted-material recovery, retained local drafts, duplicated Study tab keys, ordinary browser saves after opening, and both resolution choices. PDF annotation conflict handling remains separate work.

## Workspace whiteboards: conflicting drawings

Coding and system-design whiteboards share `BoardSession` and `BoardAutosave`. Problem loading includes a PostgreSQL fingerprint of the complete saved scene and precise update timestamp, or the `absent` token if no board exists. `saveBoard` requires that base version. Existing boards use a conditional UPDATE; an absent board uses INSERT ON CONFLICT DO NOTHING. Thus two first-time editors cannot both claim the initial save, and a stale board, clear, or loaded history sketch cannot overwrite a newer scene. The internal unversioned helper remains for intentional imports and test fixtures.

The controller keeps the complete scene, embedded image files, and expected version locally. Successful saves advance queued snapshots to their own acknowledged version before the next request. Conflicts pause retries while further canvas edits remain local. Ordinary network failures retain Retry. Loading a recovered drawing holds server writes until Save now or another edit. Missing-version legacy drafts surface a conflict rather than acquiring the current server version automatically.

**Load latest** replaces the canvas and updates the parent's current sketch for subsequent attempt snapshots. **Keep a copy** reuses the standalone Notes copy action to store a drawing block with its full scene and embedded files. It opens that note for comparison/merging and leaves the problem's saved board intact, including after the problem is removed. Copy retries reuse the same identity until another edit. Copies are included in ordinary note backups.

Drafts now use `board:<problem-id>:<tab-id>` keys in the existing IndexedDB store. Web Locks separate duplicated tabs. Overlapping mounts within one browser document share a reference-counted key claim, preserving reload recovery through React initialization. Legacy `board:<problem-id>` drafts are moved only after their complete snapshot is written under the new key; conditional removal preserves any newer legacy revision. Shared local-write queues prevent a remount from reading before an earlier write finishes. Storage read failures protect unread drafts from being overwritten.

Validation covers initial-save and update races, stale clears, deleted boards, version advancement, separate tabs, legacy migration, held recovery, embedded file copies, and both conflict choices in coding and system-design browser workspaces. No schema migration or additional dependency is required.

## Notes Trash

Standalone Notes use nullable `knowledge_notes.deleted_at` (migration `0024_note_trash`). **Move to Trash** is a version-checked update, retaining the original ID, title, folder, tags, blocks, creation time, and pin preference. There is no automatic expiry. The editor requires pending work to save or be preserved as a copy before moving the saved note to Trash. Another tab's stale save cannot modify or reactivate a trashed note. Trash and restore change the version, so a pre-Trash editor also cannot overwrite a restored note.

Active note reads, pin listings, wiki completion, and the persistent graph/search index exclude trashed rows. The existing change trigger queues index updates for Trash and restore, publishing removal/reappearance and repairing incoming links. Trashed notes remain in PostgreSQL, so image cleanup continues to protect every referenced asset. Drawings and their embedded files remain inside the retained block JSON. Folder operations ignore trashed notes; restore recreates the original folder if needed. Restoring preserves the original ID, so existing direct links reconnect without rewriting them. A new active note with the same title is allowed while the original is in Trash; restoring it can make title-only wiki links ambiguous, while stable ID links remain exact.

`/notes/trash` is reachable from the Notes header. Its list reads only metadata and block counts, with title/folder/tag search. Restore opens the recovered note. **Delete permanently** has a separate confirmation and deletes only a row currently in Trash; it cannot remove an already restored note. The row lock implicit in the conditional mutation prevents a stale permanent-delete action from deleting an active note. Asset cleanup then applies the existing reference checks and upload grace period.

Portable backups include all Notes and an optional nullable ISO `deletedAt` field. Restore preserves Trash state, image references, and pins. Older backups without the field import notes as active. Explicit backups remain independent copies: permanently deleting a note does not delete older backup archives. Retrying a conflict-copy request cannot claim a changed or trashed existing note as a successful active copy.

Validation covers index removal and restored backlinks, stale writes and active-note permanent-delete rejection, old image retention, metadata/pin recovery, folder recreation, Trash backup round-trips and older backups, and the browser move/restore/permanent-delete flow on desktop and mobile. Migration `0024` is additive and has been applied to the local development database. Journal Trash is described below; Study Trash is documented in [study-workspace.md](study-workspace.md#study-trash).

## Journal Trash

Journal entries use nullable `journal_entries.deleted_at` (migration `0025_journal_trash`). The entry header exposes **Move to Trash** directly. It first saves pending work, then checks the expected version in the Trash update. Failed saves, unresolved recovery, and conflicting versions retain the local draft instead of removing it. Trash and restore change the version; stale editors cannot write to trashed entries or overwrite a restored snapshot. Date, ID, title, tags, pin state, blocks, and creation time are preserved. There is no automatic expiry.

`/journal/trash` is available from the Journal header. It lists metadata and block counts without fetching bodies, supports title/date/tag search, and offers Restore and separately confirmed Delete permanently. Restore reopens the entry and clears its removal marker in the mounted timeline. Permanent deletion checks that the row is still in Trash, so it cannot delete an entry already restored by another tab. The internal hard-delete helper remains for intentional cleanup; UI actions always go through Trash.

Active timeline/calendar data, index/search/graph source reads, organization updates, and date-based quick additions exclude trashed entries. A quick addition creates or appends to an active entry and cannot reactivate a trashed one. The existing index trigger publishes removal and restoration of the same stable document ID, reconnecting backlinks. Image cleanup continues to read references from all journal rows, including Trash, until permanent deletion. Embedded drawing images remain in block JSON.

Portable backups include optional nullable ISO `deletedAt` for journal entries. Restores preserve Trash and pin state, stable IDs, and remapped image references. Older backups without the field import journal entries as active. Permanent deletion leaves independent backup archives untouched.

Validation covers stale writes and active-entry permanent-delete rejection, image retention/cleanup, restored backlinks, quick additions ignoring Trash, backup round-trips and older backups, and desktop/mobile browser move/restore/permanent-delete flows. Migration `0025` has been applied to the local development database. Study Trash is documented in [study-workspace.md](study-workspace.md#study-trash).

## Global search / quick switcher

The navigation header offers Search everywhere in the authenticated app. Ctrl+K or Command+K opens a native dialog, reusing the app's existing modal pattern with no command-menu dependency. Other open dialogs retain their shortcuts. The search dialog focuses its combobox, supports arrow selection and Enter navigation, closes with Escape, contains Tab focus, and returns focus on close. Mobile uses the same header entry point. No search request runs until the dialog opens; closing aborts in-flight requests. Queries debounce by 150 ms and stale responses are ignored. Failed requests offer an explicit retry.

`/api/knowledge/search?details=1&q=...` returns up to 20 metadata results, or eight recently edited documents for an empty query. Existing callers without `details=1` retain ID-only responses. Both paths use the persistent knowledge index; the switcher does not download the full catalog or parse note bodies in the browser. Queries are bounded to 2,000 characters. Exact titles rank first, then title prefixes, title substrings, and body/tag matches, with stable recency/title/ID ordering. LIKE wildcard characters are escaped and treated literally.

Results include title, document type, folder/workspace location, a few tags, and at most 200 characters of indexed text around a body match. They contain no source blocks or image bytes. Selecting a result opens its stable document URL directly. The index covers Notes, Journal, Study chapter notes/material titles, problems, and personal solution notes; it does not index arbitrary original PDF contents or video transcripts. Items in Trash are excluded by the existing source/index rules. Open search refreshes after local knowledge-change events, and every new request flushes queued index changes.

Validation covers ID-only API compatibility, bounded responses, literal substring matching, title ranking, cross-type/body matches, Trash exclusion, errors, keyboard/focus behavior, navigation, and mobile/tablet header sizing. No schema migration is required.


## Portable Markdown export

Notes and Journal offer **Export Markdown** in the document header. The control flushes pending edits before requesting an export; recovery/conflict resolution must finish first. Settings → Backups & data offers Notes and journals, Notes only, or Journals only. Bulk exports contain saved documents and omit Trash and browser-only drafts. This feature does not export Study chapter notes or personal solution notes.

`GET /api/export/markdown` returns a ZIP; optional `kind=note|journal` filters the scope and `id=...` selects one active document. Invalid scope/IDs return 400, absent/trashed documents return 404. The server reads the selected content and Note/Journal headers in a repeatable-read transaction. Existing knowledge headers resolve wiki links to other app documents. Existing Markdown and `mdast-util-from-markdown` supply parsing; the already installed `@zip.js/zip.js` builds the archive. No new dependency, schema change, or external service is required.

Each document becomes a `.md` file with JSON-quoted YAML frontmatter for title, tags, creation/update timestamps, type, folder, and journal date. Notes retain their folder hierarchy; journals occupy `Journal/`. Safe filename components and the full hex-encoded stable ID prevent path traversal and duplicate/case-insensitive title collisions. Text remains Markdown, including headings, task lists, and tables. Code uses fences longer than any backticks in its body. Block labels become headings; videos and problems become ordinary links.

A Markdown AST identifies actual links, images, and reference definitions. Code and escaped link syntax stay untouched. Resolved wiki links and internal Note/Journal links become relative, URI-encoded paths when their targets are included. Links to app documents outside the selected archive retain the application's absolute address; external URLs remain unchanged. Image blocks and inline `/api/assets/:id` references become local links into `attachments/`; each referenced database image is included once, as its original bytes with a MIME-derived extension. External images/videos are not fetched.

Drawing blocks become linked, editable `.excalidraw` files using the existing portable scene format. Embedded image data URLs remain inside each drawing. These attachments can open in Excalidraw or the Obsidian Excalidraw plugin; no PNG/SVG preview is generated. Missing database images or referenced drawing image files abort the export rather than silently producing incomplete content.

The server creates the ZIP in a private temporary directory before returning download headers. Images are read individually rather than collected into a base64 manifest. Exported content is capped at 500 MB. The resulting file streams to the response and is removed on completion/cancellation; preparation errors also remove temporary files. The browser shows preparation/download errors and leaves retry under user control. `README.md` inside the ZIP explains portability and external-link limitations. This is a reading/interchange copy; the existing full ZIP backup remains the supported app restore format.

Verification covers path safety/collisions, AST rewriting and code preservation, every block type, metadata, exact image-byte preservation, embedded drawing images, bulk/type/single selection, Trash exclusion, missing-attachment errors, API validation and download headers. Database checks run only in a disposable database.

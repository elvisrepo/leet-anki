# Study workspace

Implemented on 2026-10-24. The Study tab handles uploaded PDF books, YouTube resources, and external courses. It reuses the journal block editor, headings/contents parser, image storage, Excalidraw integration, knowledge index, backlinks, and graph.

## Workspace and organization

`/study` opens a lightweight library with materials sorted by recent chapter activity, saved chapter/page or playback details, and Resume/Start actions. Search covers titles, topics, and the saved chapter; a source-type filter separates PDF books, YouTube, and external course links. It reuses the existing AddMaterial upload/link dialog. The first-material prompt appears only for an empty library; a filtered empty result offers Clear filters. The landing route loads resource/resume metadata, without the knowledge snapshot, reader, or block editor. `/study/<id>` continues to open the full reading workspace.

Materials are optionally grouped by a topic. A material contains ordered units, which can represent book chapters, sections, course modules, or lessons. Parent IDs provide nested navigation. Each material starts with a book-wide or course-wide notes document. Units have independent block notes, tags, completion state, and reading/playback positions.

The desktop workspace contains the library, resizable Source and Notes panes, and an optional context sidebar on wide screens. Source-only and notes-only views are available. On smaller screens the library collapses, the source and notes switch views, and context opens in a native modal drawer. Contents navigation reuses the journal table of contents, including custom block titles and heading jumps.

Chapter selection changes the source position and notes together. Scrolling through a PDF does not switch the notes document. Note saves are debounced by 900 ms and serialized. Library navigation flushes note saves before moving away; failures keep the current chapter open for retry. The PDF viewer remains mounted across ordinary chapter changes. Reading-position saves are separate from block saves and do not reindex document bodies.

## Material sequence and continuation

The contents pane uses native drag handles to reorder active materials within a topic or Unfiled. Up/down buttons and Alt+Arrow up/down on a handle provide alternatives. Search disables dragging so hidden materials cannot make the target ambiguous. `placeStudyMaterial` validates the complete order captured at drag start inside the same transaction/advisory lock used by other material mutations. A stale order, cross-topic target, or trashed parent is rejected; stale clients refresh before another drag. Only existing `sort_order` metadata changes. Notes, source positions, and completion state are untouched; no migration is required, and existing backups already preserve the order.

Topic library cards and the topic overview reuse `continueStudy`: resume the most recently opened unfinished material, otherwise start the first unfinished material in sequence; when all are complete, offer Revisit. The workspace shows the current material's place and a Next material action. Completing a material remains an explicit action.

Continuation URLs carry `resume=1`. The server resolves the latest valid saved chapter and its PDF page or YouTube time on navigation instead of embedding potentially stale positions in client links. Explicit chapter/page/time links keep their existing precedence. Workspace Continue and Next use the existing navigation flush, saving pending shared notes, PDF annotations, and positions before leaving; save failures or recovery conflicts keep the current material open. Topic notebooks remain shared across the sequence.

Validation covers pure ordering/continuation choices, transactional ordering and stale concurrent changes in a disposable database, and an isolated Electron check for drag persistence, saved-chapter continuation, and saving an edited shared notebook before Next.

## PDF integration

The reader integrates **EmbedPDF 2.15.1**, an MIT-licensed viewer whose declared React compatibility includes the application's React version. Its PDFium engine, native annotation controls, search, selection, zoom, and virtualized viewer are reused rather than implemented in application code.

`scripts/prepare-pdf-reader.mjs` copies the installed viewer's distribution, WASM, and worker modules to `public/pdf-reader/`. It runs during install, development startup, and normal production builds. The viewer is loaded as a browser-only module; the WASM URL is absolute and same-origin so it also works from the viewer's blob worker. Optional external UI fonts, font fallback downloads, and default stamp libraries are disabled. Binary stamp/signature/form features are outside the persisted annotation scope.

PDF uploads use a raw streaming endpoint, with progress in the upload dialog, a 100 MB limit, signature checking, temporary files, and rename-on-success. Source files use generated UUID filenames under `media/study/`, or `STUDY_PDF_DIR`. The read endpoint supports HEAD and byte ranges. Files are served through the existing application passcode gate rather than a public uploads directory.

On first successful opening, the application imports embedded PDF outline destinations into chapters and nested sections, inferring page ends. If manual chapters already exist, it retains them. PDFs without outlines can be organized using chapter settings. Page ranges use one-based PDF page numbers, which can differ from printed page numbers.

Original PDF files remain separate from annotations. `study_annotations.data` holds the viewer's portable annotation object, with page, selected text, comment, color, and chapter ownership stored alongside it. An edit or deletion of a mark embedded in the uploaded PDF records its source annotation ID so the reader can match it on reopen. A deletion record travels with the annotation data in a workspace backup.

The app writes queued annotation changes to IndexedDB until PostgreSQL acknowledges the save, and retries pending changes on reopen or reconnect. Highlight save failures show a retry action. Personal page bookmarks use the same PostgreSQL table.

Within a focused PDF viewer, **Ctrl+S** or **Cmd+S** commits an open text edit, waits for the viewer's annotation changes to reach its PDF engine, and downloads an annotated copy. **Document Menu → Export** also downloads a PDF copy. The copy contains PDF marks. The workspace ZIP carries the Study notebook and its app bookmarks.

The locally prepared viewer preserves line breaks when editing and reopening multiline Text or Callout annotations. The docked viewer positions its menus relative to the application window so the pane can display and receive clicks on **Document Menu → Export**.

Reading-position restoration waits for the viewer layout, preventing the startup page from overwriting the saved position. Selecting text can create a block quotation with a source-page reference; highlights can also be sent to notes. Cross-chapter citations preserve the original source chapter. Clicking a source reference restores its page and, when present, selects its highlight.

## Video and course sources

YouTube uses the official IFrame Player API, loaded only for YouTube materials. Video position and ID are saved, including the current video when a playlist is used. “Note this moment” inserts a timestamp reference into the current lesson's blocks. Selecting a timestamp cues/seeks the appropriate video. Individual videos can be entered as lessons under modules; playlist contents are not automatically fetched from YouTube.

External courses retain a validated provider URL plus optional lesson URLs. They open at the provider alongside the app's notes, rather than assuming that authenticated course players allow embedding. The application does not download protected course videos or copy provider content.

## Persistence, links, and backups

- `study_resources`: title, topic, source kind/URL, PDF filename/size, page count, outline-import state, remembered unit.
- `study_units`: stable identity, parent/order, title, page range, lesson URL, reading/video position, completion, tags, and full journal blocks.
- `study_annotations`: source and chapter ownership, page, text/comment/color, kind, and portable viewer data.

Migrations `0020` and `0021` add these records. Source document mutations enqueue `study:<unit-id>` in the existing persistent knowledge index. Topic/material metadata changes are also reflected in search. Page positions, completion, and annotations do not force body reindexing. Study documents have their own graph color and can be selected in Notes' document-type filter.

Stable source URLs look like `/study/<resource>?unit=<unit>&page=12&highlight=<annotation>` or use `t=<seconds>&video=<video-id>`. For backlinks and graph edges these normalize to the chapter's document URL, while the actual citation retains its source location. Material hierarchy and shared tags do not create implicit graph edges. Resolvable wiki links are pinned before chapter/material renames.

A shared recent-material query reads a small resume projection rather than note blocks or PDF bytes. It selects one chapter per material, preferring its valid saved `last_unit_id`, and falls back to the first chapter if that reference is missing or belongs to another material. Targets are ordered by chapter recency. Opening a chapter or saving page/video position updates its `updated_at`; this does not fire the body-index trigger. Resume links retain the chapter identity, and the Study workspace restores that chapter's saved page, playback time, and video identity.

New portable backups are ZIP archives created with `@zip.js/zip.js`: `manifest.json` contains validated application metadata, unit blocks, image assets, annotations, hierarchy, completion, and positions; `study/<resource-id>.pdf` contains each original PDF as binary bytes. PDFs are stored without ZIP compression or base64 expansion. Export preflights source files, metadata size, and total archive size before responding, then streams entries with backpressure. Limits are 10 GB per archive, 500 MB of manifest metadata, 100 MB per PDF, and 10,001 entries. The export reserves ZIP header overhead so its output fits the restore limit.

Settings previews a selected ZIP through range reads of the browser File, reading only metadata rather than decoding PDFs or retaining the full archive as a string. Restore sends the File directly to `/api/import`; the server spools it to a temporary file and uses Node's file-backed Blob for seekable ZIP reads. This route bypasses Next's proxy body cloning/buffering and enforces the same optional app-passcode cookie itself before reading the upload. Streamed PDFs pass signature, length, and ZIP CRC32 checks before the database transaction. Invalid paths, duplicate/encrypted/unexpected entries, missing PDFs, and mismatched inventories are rejected.

Restores stage new randomly named PDF files before the database transaction; validation failure or rollback removes staged files, and committed restores remove replaced files. Temporary archives are removed after success or failure. Older JSON backups with inline base64 PDFs remain supported up to 500 MB; backups without Study data leave existing materials intact. Metadata and non-PDF inline assets still use bounded in-memory JSON, so this change removes PDF-related memory growth rather than making all backup data streaming. Browser drawing drafts are not included.

**Database-only dumps do not contain file-backed PDFs.** For those backups, copy `media/study/` (or `STUDY_PDF_DIR`) separately. Settings identifies the portable ZIP backup as the option that includes PDF files. Source PDFs must be kept when migrating the application to a new machine. Archive restore also needs temporary disk space for the upload and newly staged PDFs while existing PDFs remain available.

## Validation and current boundaries

Pure tests cover source URL handling, hierarchy ordering, canonical chapter links, backup bytes, ownership, cycles, and page ranges. Disposable-database tests cover uploaded files, automatic/manual organization, notes, image retention, highlights, position persistence, original-source links, full/legacy restore, and deletion. Browser checks cover real PDF loading/selection/highlights, chapter extraction, reload and resume, citations, block notes, and mobile drawers/layout. A deterministic YouTube API double verifies timestamp wiring independently of a public video's availability.

The reader operates on the PDF's existing text layer; no OCR service is added. Resources are not automatically populated with a course provider's full syllabus. Review questions, spaced-repetition scheduling for Study, and real multi-node database labs remain separate work.

## Main sources

- [Data model and helpers](../../lib/study.ts), [schema](../../lib/db/schema.ts), [queries](../../lib/study-queries.ts), [actions](../../app/study/actions.ts)
- [Workspace](../../components/study/study-workspace.tsx), [PDF reader](../../components/study/pdf-reader.tsx), [video adapter](../../components/study/video-source.tsx), [notes](../../components/study/study-notes.tsx), [context](../../components/study/study-context.tsx)
- [File storage](../../lib/study-storage.ts), [upload](../../app/api/study/pdf/route.ts), [file serving](../../app/api/study/pdf/[id]/route.ts)
- [Backup validation](../../lib/study-backup.ts), [file staging/restore](../../lib/study-backup-storage.ts), [import endpoint](../../app/api/import/route.ts)
- [EmbedPDF upstream](https://github.com/embedpdf/embed-pdf-viewer), [YouTube Player API](https://developers.google.com/youtube/iframe_api_reference)

## Recoverable note drafts

Chapter and lesson notes reuse `DocumentAutosave` and `idb-keyval`, with per-tab IndexedDB keys `study:<unit-id>:<tab-id>`. Each snapshot contains the blocks and tags together, including complete embedded Excalidraw scenes and source citations. Saves debounce for 900 ms; failed requests retain the latest snapshot and offer Retry save. Online and visibility events retry pending work. Reloading the same tab offers Restore draft or Use saved notes before editing or inserting quotations. Restoring updates the live context sidebar and loads linked problem cards. Recovered drafts stay local until Save recovered draft or another edit; chapter navigation does not silently save them. Successful intentional deletion clears the current chapter draft.

Local drafts supplement server saves. The device recovery file can preserve them with their referenced images before clearing browser data or moving machines. Study note saves reject stale versions across tabs and devices. The version covers blocks, tags, and a lifecycle revision, so page or playback position changes do not trigger conflicts. On conflict, load the latest saved notes or keep a separate copy in Notes. PDF annotations use a separate autosave and recovery queue.

## Study Trash

Migration `0026_study_trash` adds nullable `deleted_at` to materials and chapters, plus `study_units.note_revision`. Materials are hidden as a whole without marking their chapters individually deleted. Restoring a material therefore preserves any chapter Trash choices made before the material was trashed. Trash has no automatic expiry. Active library/resume queries, notes, annotations, PDF serving, and graph/search source reads all exclude trashed items. The index triggers include Trash updates, so restoring the same IDs reconnects direct links.

A chapter may be trashed only after active children have been moved or trashed, and a material keeps at least one active notes document. Otherwise move the entire material to Trash. Restore requires the parent material and parent chapter to be active. Permanent chapter deletion removes that chapter and any trashed descendants; it refuses to remove an active/restored descendant. Permanent material deletion cascades its chapters and annotations, then removes its PDF file. If file cleanup fails after the database deletion commits, the action reports the failure and a leftover PDF may require cleanup; Trash itself never removes files. Independent backups remain untouched.

All mutations lock the material before its chapters. Note saves, progress, annotation changes, chapter edits, and Trash/restore use this order, rejecting updates after an item becomes inactive. Lifecycle operations increment `note_revision`, invalidating pre-Trash note versions after restore without making page or playback changes conflict with notes. Trashed block references continue protecting image assets from orphan cleanup; Excalidraw image files remain embedded in scenes.

The workspace waits for note, highlight, and reading-position queues before moving an item to Trash. A failed save or unresolved recovered draft keeps the editor open. While the operation runs, controls stop accepting edits and new playback-position events are ignored. Only a successful move clears the current chapter's browser draft.

`/study/trash` is linked from the Study library and workspace headers. It lists material and chapter metadata without bodies/PDF bytes. Material cards represent the entire retained resource. Individually trashed chapters appear once their material is active; children explain when their parent must be restored first. Restore opens the original material/chapter. Permanent deletion has a separate confirmation naming the PDF/notes/highlights affected.

JSON and portable ZIP backups include Trash state, lifecycle revisions, original PDFs, highlights, progress, hierarchy, note blocks, and image references. Older backups without these fields restore items as active with an initial revision. Validation rejects invalid timestamps, revisions, and active chapters under trashed parents. The migration has been applied to the local development database.

Validation covers retained PDF bytes, progress/highlights and note recovery, independent child/parent Trash, permanent chapter descendants, stale mutations, source-index removal/restoration, backup compatibility, and desktop/mobile browser actions. The isolated database runner also accepts specific test files, for example `npm run test:knowledge-db -- tests/study-trash-db.test.ts`.

## Study home design

The `/study` front page follows the supplied Study home HTML reference: a compact header/search, two recent-source cards and a recall-due card, topic cards with source badges and progress, a New topic tile, and a compact Inbox strip. The existing app navigation and local fonts remain in use; the reference's runtime, vendor scripts, external font downloads, and sample data are not copied into production.

`getStudyHomeStats` aggregates active source-section totals/completion, shared topic notebook block counts, source-linked recall card counts and last activity. It excludes trashed chapters, materials and parents. Shared note counts include the topic notebook rather than copied earlier material notes. Recall-card totals include suspended cards, matching Cards totals. The prominent due card deliberately covers **all decks**, and links to the existing global due-card session. It is labeled accordingly. These queries return counts and timestamps without transferring note bodies, PDF bytes or a knowledge snapshot to the front page.

Continue cards use real saved material/chapter positions and the existing `resume=1` navigation intent. Only unfinished active materials appear there; when none has been opened, the area offers starting points. PDF bars indicate reading position in the known page count. Video cards display saved timestamps without claiming a duration or completion percentage, since durations are not stored. Topic bars represent completed source sections, separately from whole-material completion. Topic cards retain Start/Continue/Revisit actions.

Topics sort by recent source/notebook activity, title, or creation date. Search covers topic titles/descriptions, material titles/types and topic membership; it does not claim to search note bodies. The existing global search remains available for those. Inbox expands into the existing material-to-topic controls, and Study options exposes Add material, Manage materials and Trash. Topic options connect to editing and adding materials, without fake archive actions. Empty/search/all-complete states use live metadata. On narrow screens the rows and topic grid stack without horizontal page overflow.

## PDF reading workspace

The PDF workspace follows the supplied Workspace PDF HTML reference: a compact topic header, a materials/contents rail, the real PDF reader, and the shared topic notebook. Materials and notebook can be hidden independently; the source/notebook divider remains adjustable. Narrow screens stack the reader and notebook and show contents in an overlay. Other source types retain their existing workspace.

The notebook opens on **Blocks** by default and has three views over existing data. **Notes** presents text blocks as source-linked cards, with filters derived from real Markdown citations and an “On this page” group. **Cards** opens the existing recall library. **Blocks** exposes the complete editor for text, code, drawings, images, videos and linked problems. Filters only change presentation; they never replace or save a subset of the notebook. The block editor stays mounted behind all three tabs so autosave, conflict handling and draft recovery continue working.

The quick composer appends an ordinary text block to the topic notebook, with an optional Markdown citation to the current PDF page/chapter. Save or Ctrl/Cmd+Enter uses the existing notes save queue. Unsubmitted text is retained locally per notebook/material across navigation and reload. Once appended, existing block draft recovery protects the note; failed saves retry the same block. PDF text selections retain their existing citation and recall-card actions. Chapter completion saves notes, highlights and reading position before navigating to the next chapter or material. The header reports real source-section completion, and material progress uses saved PDF pages or video timestamps.

EmbedPDF continues rendering the original PDF with its native page, zoom, search, selection and annotation tools. Highlights, original PDF storage and existing backups are unchanged. No reference vendor runtime, fake PDF text, hard-coded notebook counts or sample book content is included.

## Video reading workspace

YouTube sources reuse the PDF workspace shell and shared notebook, following the supplied Workspace Video reference. The left rail lists topic materials, timestamp markers and lessons; the center keeps the actual YouTube iframe player. The player fills the source pane width at a 16:9 aspect ratio and grows or shrinks with the divider; large players scroll vertically with their controls rather than keeping a fixed width cap. The transport exposes back/forward ten seconds, a seek slider, playback speed, and note/card markers when the provider reports a duration. Unknown durations are not invented. Marker links seek through the existing playback controller without recreating the active player. Playlist citations preserve the exact video ID.

Notes, Cards and Blocks remain views over the shared topic notebook. Notes near the current timestamp are grouped at this moment; other video notes, notes from other sources and general notes have separate headings. Quick-note saves and recall-card creation query the player directly for the exact timestamp, rather than using the periodically saved playback position. The Block action creates and opens a timestamp citation block in the full editor, where any existing block type can be inserted. N/B/C shortcuts work while the reader controls are focused, without intercepting typing or the YouTube iframe's own keyboard controls. D completes a lesson after flushing saves. Unsubmitted quick-note text uses the same local draft storage as PDF notes.

The lightweight marker query reads active source-linked recall-card questions and timestamp metadata; it does not load answers or invoke AI. It refreshes on existing recall change events. Notes derive markers from actual Markdown source links; code examples are excluded. Pure citation/playback tests and an isolated Electron test with a deterministic YouTube API adapter verify exact timestamp persistence, seek without remount, transport/rate changes, notebook tabs, chapter completion and mobile overflow. The adapter test does not assert third-party network availability.

Drawing blocks expose **Expand drawing** while editing. In the Study workspace the existing canvas fills the notebook pane, leaving the PDF/video source visible and usable; elsewhere and on narrow screens it uses the viewport. **Return to block** restores its inline size. The canvas remains mounted through both transitions, preserving its scene, image files, selection and undo history. Resize/scroll observers keep it aligned with the pane, and hidden notebook controls temporarily leave the keyboard tab order. Existing notebook autosave handles all scene changes.

Validation follow-up: the broader PDF workspace check intermittently reaches the next chapter URL while the viewer stays on its prior page. Drawing-only validation covers full-pane bounds, canvas continuity and a saved rectangle independently. No speculative PDF navigation changes were retained with drawing expansion.

## Optional block pane and companion material

PDF/video workspaces offer a **Block pane** beside the notebook. Text, code and drawing blocks expose **Open in side pane**; the pane's selector can switch between these blocks, and **Return to notebook** or its close button moves the editor back. **Notebook view / Focus this block** limits the notebook to a chosen block while other editors remain mounted. Two keyboard/pointer dividers adjust source/notebook and block-pane widths. Narrow screens stack the panes.

Each supported block owns a stable React portal host. Moving that host between its inline location and the dock preserves the existing rich-text editor, Monaco model or Excalidraw instance, rather than copying block data or mounting a second editor. Updates continue through the same JournalEditor actions, note version checks, local draft recovery and autosave queue. Original note `inert` state is mirrored into the portal during loading/recovery. Recall selection recognizes the dock as part of the notebook. Invalid/deleted block IDs fall back to the normal notebook. Browser-local preferences, keyed by the notebook ID, remember the selected block, focused notebook block and divider widths across materials in the topic.

YouTube sources also offer **Below the video → Show another material**. On desktop a horizontal divider splits the source column into independently scrolling video and companion areas; its height ratio is remembered per primary material. The video fits the available width and height above its capture controls. Narrow screens stack the sources. Its material/chapter selectors are independent of the primary player and the shared notebook. PDFs reuse EmbedPDF with zoom, search, highlights, recall creation and selection-to-notes, using the companion's own resource/chapter/page in citations. Other YouTube, Google and external materials use their existing reader components. The read action validates active materials and matching topic membership and returns only resource metadata, unit summaries and annotations, never the companion's notebook bodies. Switching, closing and workspace navigation flush its pending annotations and reading/playback position first. The selected companion is remembered locally per primary material.

### Source focus view

**Focus view** hides the application's source title/actions, capture/transport controls, companion material/chapter selectors, and PDF selection-to-notes/recall strip. The original YouTube playback controls, native EmbedPDF reading tools, reader errors/retry buttons and resize dividers remain available. **Show controls** in the workspace header restores everything. Each material also has a small restore button; hovering at its top edge or tabbing to its restore button temporarily reveals that region's controls. A new focus session starts with controls collapsed again. The preference is stored locally per study topic.

Controls use visibility wrappers; the video, PDF engines and notebook/docked editors stay mounted throughout toggling. Hidden controls leave the tab order. Region-specific reveal state prevents controls in one material from unnecessarily expanding the other. Reader-size observers adapt the video to the reclaimed space. The integration check verifies hiding, hover/keyboard access, restoring controls, persistence across reload, and reader/canvas identity alongside existing save and layout tests.

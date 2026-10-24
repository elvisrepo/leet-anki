# Study workspace

Implemented on 2026-10-24. The Study tab handles uploaded PDF books, YouTube resources, and external courses. It reuses the journal block editor, headings/contents parser, image storage, Excalidraw integration, knowledge index, backlinks, and graph.

## Workspace and organization

Materials are optionally grouped by a topic. A material contains ordered units, which can represent book chapters, sections, course modules, or lessons. Parent IDs provide nested navigation. Each material starts with a book-wide or course-wide notes document. Units have independent block notes, tags, completion state, and reading/playback positions.

The desktop workspace contains the library, resizable Source and Notes panes, and an optional context sidebar on wide screens. Source-only and notes-only views are available. On smaller screens the library collapses, the source and notes switch views, and context opens in a native modal drawer. Contents navigation reuses the journal table of contents, including custom block titles and heading jumps.

Chapter selection changes the source position and notes together. Scrolling through a PDF does not switch the notes document. Note saves are debounced by 900 ms and serialized. Library navigation flushes note saves before moving away; failures keep the current chapter open for retry. The PDF viewer remains mounted across ordinary chapter changes. Reading-position saves are separate from block saves and do not reindex document bodies.

## PDF integration

The reader integrates **EmbedPDF 2.15.1**, an MIT-licensed viewer whose declared React compatibility includes the application's React version. Its PDFium engine, native annotation controls, search, selection, zoom, and virtualized viewer are reused rather than implemented in application code.

`scripts/prepare-pdf-reader.mjs` copies the installed viewer's distribution, WASM, and worker modules to `public/pdf-reader/`. It runs during install, development startup, and normal production builds. The viewer is loaded as a browser-only module; the WASM URL is absolute and same-origin so it also works from the viewer's blob worker. Optional external UI fonts, font fallback downloads, and default stamp libraries are disabled. Binary stamp/signature/form features are outside the persisted annotation scope.

PDF uploads use a raw streaming endpoint, with progress in the upload dialog, a 100 MB limit, signature checking, temporary files, and rename-on-success. Source files use generated UUID filenames under `media/study/`, or `STUDY_PDF_DIR`. The read endpoint supports HEAD and byte ranges. Files are served through the existing application passcode gate rather than a public uploads directory.

On first successful opening, the application imports embedded PDF outline destinations into chapters and nested sections, inferring page ends. If manual chapters already exist, it retains them. PDFs without outlines can be organized using chapter settings. Page ranges use one-based PDF page numbers, which can differ from printed page numbers.

Original PDF files remain separate from annotations. `study_annotations.data` holds the viewer's portable annotation object, with page, selected text, comment, color, and chapter ownership stored alongside it. Highlight creation, edits, deletion, and Undo are saved through an ordered request queue. Imported annotations are restored without treating the original import as a new user highlight. Personal page bookmarks use the same table. Highlight save failures show a retry action.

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

JSON exports include original PDF bytes as base64, unit blocks, image assets, annotations, hierarchy, completion, and positions. Restores validate references and stage new PDF files before the database transaction; rollback removes staged files, and committed restores remove replaced files. Older backups without Study data leave existing materials intact. The Settings importer previews locally and uses a dedicated HTTP restore endpoint for PDF-inclusive backups, with a 500 MB import limit. Next's proxy buffer is configured above this transport limit; Server Action domain limits remain unchanged.

**Database-only dumps do not contain file-backed PDFs.** For those backups, copy `media/study/` (or `STUDY_PDF_DIR`) separately. Settings identifies JSON export as the option that includes PDF files. Source PDFs must be kept when migrating the application to a new machine.

## Validation and current boundaries

Pure tests cover source URL handling, hierarchy ordering, canonical chapter links, backup bytes, ownership, cycles, and page ranges. Disposable-database tests cover uploaded files, automatic/manual organization, notes, image retention, highlights, position persistence, original-source links, full/legacy restore, and deletion. Browser checks cover real PDF loading/selection/highlights, chapter extraction, reload and resume, citations, block notes, and mobile drawers/layout. A deterministic YouTube API double verifies timestamp wiring independently of a public video's availability.

The reader operates on the PDF's existing text layer; no OCR service is added. Resources are not automatically populated with a course provider's full syllabus. Review questions, spaced-repetition scheduling for Study, and real multi-node database labs remain separate work.

## Main sources

- [Data model and helpers](../../lib/study.ts), [schema](../../lib/db/schema.ts), [queries](../../lib/study-queries.ts), [actions](../../app/study/actions.ts)
- [Workspace](../../components/study/study-workspace.tsx), [PDF reader](../../components/study/pdf-reader.tsx), [video adapter](../../components/study/video-source.tsx), [notes](../../components/study/study-notes.tsx), [context](../../components/study/study-context.tsx)
- [File storage](../../lib/study-storage.ts), [upload](../../app/api/study/pdf/route.ts), [file serving](../../app/api/study/pdf/[id]/route.ts)
- [Backup validation](../../lib/study-backup.ts), [file staging/restore](../../lib/study-backup-storage.ts), [import endpoint](../../app/api/import/route.ts)
- [EmbedPDF upstream](https://github.com/embedpdf/embed-pdf-viewer), [YouTube Player API](https://developers.google.com/youtube/iframe_api_reference)

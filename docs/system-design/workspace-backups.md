# Portable workspace backups

## What the archive contains

**Settings → Backups & data → Workspace backup** downloads one ZIP with a portable application-data snapshot, original uploaded PDFs, saved coding and system-design replay files, saved behavioral audio, and saved working code. The ZIP also includes desktop window and tab layout and browser bookmarks when available.

The application-data snapshot preserves the existing supported settings, progress, attempts and code/sketch snapshots, journals/notes/solutions, image attachments, learning points, recall cards/decks/schedules/review history, behavioral preparation, study topics/materials/notes/annotations, and AI feedback. Trashed documents remain represented. Legacy database-backed narration is retained through the existing payload.

This is a logical application backup, not a raw PostgreSQL dump. Database snapshots remain available separately. The app's seeded problem catalog and installed code/dependencies must be present on the destination machine; unknown problem slugs are reported as skipped. Cached external statements/pages, browser sign-ins/cookies, API connection secrets, unsaved browser drafts and unlogged recording uploads are excluded. Browser tab URLs are included in desktop layout, so keep the archive private.

## Export and inspection

Save changes and finish logging active recordings before export. **Check contents & size** performs a read-only inventory and shows an estimated ZIP size, PDF/recording/working-code counts and desktop-layout availability. The ZIP download regenerates the inventory, so the estimate can change if the workspace is edited meanwhile. Keep the workspace idle during export for a consistent saved-work copy; export does not freeze every editor or create a database-wide transaction snapshot.

The exporter validates the complete metadata and required file inventory before returning download headers. A missing image/recording/PDF stops export instead of silently producing an incomplete archive. Each media file uses a fixed allowlisted ZIP path and is streamed with backpressure and length checks. Recordings and PDFs are not base64-encoded in JSON or loaded as one large in-memory file. Existing limits remain: 10 GB per archive, 500 MB metadata, 10,001 entries, and each media type's existing file limit.

## Format and compatibility

`manifest.json` retains the original portable payload and PDF inventory. Manifest version 2 adds a `workspace` object:

- `recordings`: safe UUID archive keys mapped to coding-attempt array positions or stable behavioral-attempt IDs, MIME type, duration and byte size.
- `workingCode`: problem slug, code and saved timestamp.
- `desktop`: sanitized workspace layout, or null when no saved desktop preferences exist.
- `browser`: optional browser bookmarks with validated HTTP(S) URLs. Browser extension settings and login state belong to the desktop profile.

Files are stored as `study/<id>.pdf` and `recordings/<uuid>.bin`. Imported media receives fresh safe local filenames, and database references are remapped. MIME metadata determines the final recording extension. Archives cannot supply filesystem destinations. Duplicate targets, unmatched files, unsafe paths, malformed metadata, unsupported types and mismatched lengths are rejected. ZIP CRC32 is checked while restoring every file.

Version 1 ZIPs and older JSON backups remain readable. Their preview warns that file-backed recordings, working code and desktop layout are absent. Replacing attempts removes their current recording attachments; older formats do not replace working code or desktop layout.

## Restore and failure handling

Selecting a backup previews its date, archive size, application-data counts, recording count/bytes, saved working-code count and desktop-layout availability. Nothing is uploaded or restored merely by previewing it. Desktop layout is an explicit optional checkbox. **Replace data & import** is the destructive confirmation.

The upload is spooled to a temporary archive. Recordings and PDFs are streamed into fresh local files and validated before opening the database transaction. The transaction takes the existing AI queue advisory lock, replaces supported application data, attaches recordings to the newly inserted attempt IDs and restores working code. If validation, CRC, filesystem staging or the database transaction fails, newly staged files are removed and current data/media are retained. Old media is removed only after a successful commit. File cleanup failure can leave unused old files rather than deleting restored data. A post-commit link-index refresh failure returns a warning instead of incorrectly reporting that data restoration failed.

Desktop preferences are staged after the database restore succeeds. The next native launch reads `workspace.json.restore` for layout and `browser-bookmarks.json.restore` for bookmarks. The browser settings store validates restored bookmarks before replacing them and keeps its current extensions and site zoom. Staging avoids overwrites from a running window's close-time save. The restore response reports any staging errors. Reopen LeetAnki to apply the preferences.

## Device recovery

**Download device recovery** creates a separate JSON file from the current browser profile, with a 64 MB limit. It includes supported pane layouts, PDF and drawing view positions, Study quick notes, and outstanding editor, drawing, Quick capture, and PDF annotation drafts. Referenced draft images are included in the file.

Restore the workspace ZIP first when moving to another machine. Device recovery then replaces matching view preferences and stages drafts for their editors. Note and board drafts are available through the editors' recovery paths, and notebook image references are remapped after upload. Pending PDF annotation changes use the PDF reader's autosave queue on reopen. Existing pending drafts take precedence when entries conflict. Browser sessions stay in their original profile.

Archive access uses the existing app passcode protection. The streaming import endpoint retains its own access check and bypasses proxy body buffering. No raw SQL or archive-provided commands are executed.

## Restored images

A restore reuses a stored image with the same type and identical bytes, and adds only images that are missing. Restoring the same backup repeatedly does not grow the database.

## Recall-image retention

Live preflight found that orphan-image cleanup did not consider images used only by recall cards. Cleanup now preserves attachment URLs referenced in either card side, with a numeric boundary to distinguish IDs. A disposable-database test ages a referenced image and an actual orphan, confirms only the orphan is removed, and verifies the retained image survives archive restore with its remapped ID.

## Verification

Unit tests cover old/new formats, preview inventory, file streaming, invalid references and paths, duplicate targets, recording CRC corruption and staging cleanup, desktop preference opt-in, preference-staging warnings and pending-layout application. The existing over-500-MB streaming PDF test remains in place. A disposable PostgreSQL database verifies video, behavioral audio, PDFs, working code, recall images and desktop layout, including a forced mid-transaction error that retains original data and files. Live Electron checks inspect current workspace size and exercise a synthetic ZIP preview without restoring current data.

Main files: `lib/workspace-backup*.ts`, `lib/backup-archive*.ts`, `lib/recording-backup-storage.ts`, `lib/queries.ts`, `desktop/profile.mjs`, `desktop/workspace-store.mjs`, and the existing export/import routes and UI.

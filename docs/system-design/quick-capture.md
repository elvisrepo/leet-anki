# Quick Capture

Quick Capture collects an idea, URL, or screenshot while studying or browsing.
It uses the existing block model rather than introducing another document type.

## Desktop and web

`desktop/quick-capture.mjs` owns a single, always-on-top window. The shell's
**+ Capture** button and Workspace menu open it. Ctrl/Command+Shift+Space also
opens it from other applications while LeetAnki is running. Electron requests
the global shortcut through the available OS facility; if registration fails,
the button remains available. Smoke tests skip global registration to avoid
interfering with an already-running desktop instance.

The window loads the local `/capture` route with the workspace session. It has
no preload or Node bridge. External popups and navigation are denied. A saved
note/topic link opens in the main workspace. Capture does not read the browser's
page, clipboard, or screen automatically: the user types, pastes, or selects a file.
Existing app passcode checks apply to the page and saving action.

Closing the window or pressing Escape hides it. A single draft is also persisted
in IndexedDB in the app profile, including its optional File. Reloading restores
that draft. Local draft errors are displayed; saving to the database remains
available. Unsaved drafts are device-local and are not in portable workspace
backups. The web app can use `/capture` in a normal browser tab, with its own
browser-local draft.

## Saving

### Browser selections

The external browser's native context menu offers **Capture selected text…** for
nonempty, non-editable HTTP(S) page selections up to 90,000 characters. Electron
provides the selected text; the host adds the current page title and URL. No page
HTML, clipboard read, or automatic database save is involved.

The host opens Quick Capture, waits for hydration/draft recovery and any active
save, then delivers JSON data through a local DOM event. No preload or new IPC
privilege is added to the capture page. Deliveries serialize and require a receipt
from the ready capture form, preventing rapid selections from overwriting each
other. The receiver validates the source URL again and appends the passage plus
attribution to the existing draft, preserving its image, identity, destination,
and nonempty title. Empty titles use the source page title.

The resulting draft follows the existing local persistence and explicit-save
flow. If appending would exceed 100,000 characters, the existing draft is retained
and the user is asked to save it before capturing more. Native failures are shown
in the shell status. Selections are not placed in URLs or logs.

### Storage

The client sends the capture identity, optional title, text, destination, and image
through a Server Action. Limits are 200 title characters, 100,000 text characters,
and one supported image up to 5 MB. The server checks image metadata and dimensions.

- **Notes · Inbox:** create a normal note in the Inbox folder, with text/image
  blocks. The first text line supplies a title when one was not entered.
- **Study topic:** append the same blocks to the topic's shared notebook, under
  the capture title. This leaves notes from all other materials intact.

Images are stored as bytes in `journal_assets`, referenced by normal image blocks.
The asset insert and document change share a database transaction. Topic captures
lock the resource and notebook before appending; existing block and document-size
limits still apply. An overflow rolls back the image as well. Existing notebook
version checks prevent a stale editor from overwriting an appended capture.

The persisted draft identity deduplicates retries at the same destination. If a
previously saved capture's content differs, the draft is retained and the user can
explicitly keep it as a new capture. Successful saves reset the form for another
capture, retaining the destination. Saved captures participate in ordinary search,
links, Trash, and backups through their existing note or Study notebook.

No migration, AI request, external service, or separate capture store is required.

## Verification

Disposable-database tests exercise Inbox text/image saves, image rejection,
concurrent topic appends, retry deduplication, changed-content retries, stale
notebook versions, Trash exclusions, and image rollback at notebook limits.
The Electron smoke test exercises the shell button, isolated window/session,
image paste, IndexedDB recovery after reload, and closing/reopening without
submitting test notes into the user's database.

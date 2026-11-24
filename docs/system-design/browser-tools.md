# Desktop bookmarks and extensions

The external browser pane has a bookmarks toolbar and extension manager. This
adds controls around the existing Chromium views; it does not import a Chrome
profile or provide Chrome Sync.

## Send to Study

The browser tab bar's Study + button, page context menu, and Workspace menu open
the existing Add Material form over the current app page. The main process reads
the explicitly selected browser page's HTTP(S) URL and title and any non-editable
DOM selection, then hands JSON to a ready, local app receiver through a DOM event. Payloads are not placed
in app URLs or logs. The browser renderer gets no new preload or privileges.

The receiver validates the URL, identifies supported YouTube videos/playlists or
Google Docs/Sheets links, and otherwise suggests Web link. Titles and URLs remain
editable. Study topics load on demand through an authenticated Server Action;
the form itself is lazily loaded. A current form cannot be overwritten by another
send. Loading failures offer Retry/Cancel, and receipt alone never saves anything.

When text is selected, the form shows a preview and **Include selection in notes**
checked by default. The focused/context frame supplies only selected ranges, with
ancestor wrappers retained for a selected heading, list item, or code fragment.
Editable fields are excluded. Limits are 100,000 text characters and 1 MB of HTML;
unavailable rich markup falls back to native context-menu text. Nothing is copied
through the system clipboard, and raw HTML is never rendered in the app.

On explicit save, the server sanitizes the HTML, converts headings/lists/emphasis
to Markdown, and extracts code fences into normal language-specific code blocks.
Script/style/control content and unsafe links are removed; relative links resolve
against the material source. A source-link block accompanies the selection. Raw
HTML is not stored. Material creation and initial note blocks share one transaction:
unfiled materials own their notes, while topic materials append to the locked
shared notebook. Existing notes and tags remain intact. Block/size limits reject
the whole addition rather than silently discarding selected content. PDF uploads
retain their existing file flow; selection notes use link-based materials.

Add Material uses the existing creation/storage path. A selected topic owns the
shared notebook, with the new material keeping its own reading progress. The
success dialog offers Open material or Done. The send and save paths do not
navigate away from the current app document. An already visible Study route is
refreshed after saving to update its contents while preserving unaffected client
state; other workspaces are left in place. Choosing Open material navigates
explicitly. This stores a Study source link using the existing reader behavior.

Unit tests cover source detection and URL validation. Disposable-database tests
verify new sources share an existing topic notebook without overwriting notes,
and reject a deleted destination. The focused `send-study` native check opens
and edits forms without submitting data into the user's database; it verifies
prefill, topic selection, YouTube detection, repeated-send protection, cancellation,
and unchanged app/browser locations.

## Reopen closed tabs

Ctrl/Command+Shift+T, the tab-menu action, the ↶ toolbar button, and the Workspace
menu reopen the most recently closed browser tab. A session-only stack retains up
to 20 HTTP(S) URLs with pin status and strip position. Reopening creates a new
browser view, activates it, restores the position within pinned-first ordering,
and reveals the browser pane if its last tab had been closed.

If the eight-tab limit blocks creation, the entry remains available. Explicit
tab closes add entries; shutting down the main window does not populate this
stack. This is not browsing history: closed renderers, form contents, back/forward
entries, and query/search state are not retained. The stack is not written to
preferences or backups and starts empty on a fresh launch. Once reopened, the
tab participates in ordinary open-tab restoration.

Unit tests cover safe URLs, metadata-only retention, reverse ordering, bounds, and
failed creation. The focused `closed-tabs` native smoke check exercises the real
keyboard shortcut, pin/position restoration, capacity handling, and reopening
after the browser pane becomes empty.

## Site zoom

The percentage button opens a native 50–200% menu. Browser Ctrl/Command +, −, and 0
shortcuts increase, decrease, and reset zoom; Ctrl-wheel requests use the same
path. Shortcuts from the shell's address/search fields also target the browser,
while the app's existing keyboard behavior remains separate.

Browser views use Electron's isolated zoom mode. `site-zoom.mjs` explicitly applies
the saved factor to views with the same HTTP(S) origin (scheme, host, and port),
on user changes and navigation. This prevents unintended propagation into other
origins, the toolbar, app session, or extension windows. No page reload is needed
to change zoom.

Only explicit changes add an origin to `browser-tools.json`'s `siteZoom` map.
Reset deletes the entry; ordinary navigation does not write browsing history.
The map is limited to 200 origins and validated factors between 0.5 and 2. Legacy
settings without this map use 100%. Writes use the existing serialized atomic
store. Like bookmarks, zoom preferences are local profile settings rather than
application-data backup content.

Tests cover safe origin keys, steps and bounds, concurrent changes, reset, durable
settings, and matching-view updates. The focused `zoom` Electron smoke test checks
actual keyboard/menu-routing behavior, other-site isolation, and unchanged app
and shell scale. The two-launch workspace check verifies zoom restoration with
pinned tabs.

## Pinned tabs

The tab context menu provides Pin/Unpin and Close. A pinned tab uses a compact
initial with a full title/address tooltip and accessible label, appears before
normal tabs, and omits the close button. Shift+F10 opens the same native menu.
Closing from the menu remains explicit. Pinned tabs count toward the existing
eight-tab limit.

Pinning sets metadata on the existing tab; it never reloads or replaces its
WebContentsView. A stable pinned-first ordering is used for the strip, adjacent-tab
selection on close, and persistence. Each saved URL has a corresponding boolean
in `workspace.json`'s `pinnedTabs` array. Legacy files default to unpinned. Unsafe
URL filtering and sorting retain the original active tab identity. The shared
workspace sanitizer also preserves these flags through desktop-layout backups.

Tests cover legacy defaults, sorting/active identity, atomic persistence, and
portable archive round trips. The two-launch desktop workspace test pins and
unpins through native commands, checks that the view identity is unchanged, then
verifies restored order, pin state, selection, and the compact tab UI on restart.

## Find in page

Ctrl/Command+F in the workspace or external browser opens a shell search bar for that pane. It uses Chromium's
`findInPage` and `found-in-page` events, with next/previous controls, match counts,
and Escape to close and clear highlights. The Workspace menu also opens it.
The workspace preload handles the shortcut after focused editors. Ctrl/Command+K opens the app's saved-content search.

Each browser tab owns an in-memory query, visibility, count, and current request
identity. Old request results are ignored; navigation resets counts and reruns
an open query after loading. Queries are bounded at 2,000 characters and input is
debounced. Tab identities prevent delayed input from searching a newly active tab.
The workspace has its own in-memory search and closes its bar on navigation. Each bar reserves height in its own pane while open. Queries stay in the desktop session.

Unit tests cover result identity, tab isolation, closing, navigation, limits, and
layout. A focused native test (`LEETANKI_DESKTOP_SMOKE_ONLY=find` with the existing
disposable-profile `--smoke-test`) verifies actual Ctrl+F focus, case-insensitive
matches, next/previous movement, no-match feedback, tab switching, and Escape.

## Bookmarks

The address-bar star and Ctrl/Command+D open a prefilled bookmark form. An existing
bookmark for that address opens for editing. Toolbar links navigate the active
browser tab; Ctrl/Command-click opens a new tab. Named folders open native menus.
The Bookmarks manager supports titles, addresses, folder assignment, and removal.
Right-clicking a root toolbar link provides Edit, Remove, and Open in new tab.

Addresses must be HTTP(S) without credentials. Labels are rendered with textContent,
never HTML. The toolbar scrolls horizontally when needed. Its reserved native-view
bounds include all three browser-control rows, keeping links clickable rather
than beneath a WebContentsView.

## Extensions

The manager accepts unpacked folders through a native directory picker. It reads
`manifest.json` and shows the extension name, permissions, host permissions, and
content-script match patterns before enabling. Chrome Web Store installs and
packed .crx files are outside this implementation.

`browser-extensions.mjs` uses the persistent external browser session's
`extensions.loadExtension`, with local file access disabled. The app session and
native shell session receive no extensions. Enabled selections reload on each
launch; load errors are shown per extension without blocking the rest of the UI.
Disable unloads the extension. Remove forgets the selection and unloads it, while
leaving the original folder on disk. Keep that folder to continue using it; there
is no automatic extension download or update service.

When declared, action popup and options pages open in separate sandboxed windows
using the browser session, without Node or a preload. Only the selected extension's
own chrome-extension origin is allowed to navigate those windows. This is partial
extension support: Electron does not implement every Chrome API or Chrome's full
browser UI. A successful load does not guarantee every extension feature works.

Reference: [Electron extension support](https://www.electronjs.org/docs/latest/api/extensions).

## Persistence and native boundary

`browser-tools.json` in the desktop profile contains versioned bookmark and
extension selections. Updates serialize and replace the file atomically, with
owner-only creation permissions. Limits are 500 bookmarks, 20 extensions, and a
1 MB settings file. Invalid existing files are preserved and reported; mutations
are blocked until the file is repaired and the app restarted.

These are local browser-profile settings. They survive app restarts but are not
included in the application-data backup or synced with Chrome. Extension folders
are referenced by path rather than copied into the profile.

The manager is a bundled file page with a narrow preload. IPC checks the exact
window, main frame, and bundled URL. Web pages and extension windows do not receive
this bridge. The shell can open managers or known bookmark identities, but cannot
pass a folder path to install an extension; installation uses the native picker.

## Verification

Unit tests cover durable bookmark edits/deletions, unsafe URL rejection, corrupt
file preservation, extension startup loading/failures, enable/disable/remove,
and extension-page URL validation. Native smoke tests use a disposable profile
and a locally generated extension to verify toolbar links/folders, persisted
selections, content scripts in the browser session only, an isolated popup, and
disable behavior. No real extension or bookmark is installed in the user profile
by these checks.

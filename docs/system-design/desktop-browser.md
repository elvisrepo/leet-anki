# Optional Electron desktop workspace

The web application remains the main implementation. The desktop prototype hosts the same Next.js app in an isolated Chromium `WebContentsView`, with an optional independent browser pane beside it. No application data is migrated and no separate desktop database is created.

## Running it

Requires the existing PostgreSQL database, `.env`, prepared local assets, and Node 22.12+ (the installed Electron release's minimum). Install dependencies with `pnpm install`. Electron downloads its Chromium binary on first use, so that first launch needs network access.

```sh
npm run desktop
```

This prepares local editor/PDF/drawing assets, reuses the app already running at `http://localhost:3000`, or starts the existing Next.js development supervisor and its workers when the port is free. The desktop launcher checks `/api/desktop/health` before trusting an existing service. This endpoint returns only a constant application identifier, without user data, and is exempt from the optional passcode gate. Normal application pages and APIs retain their existing gate.

When the desktop window closes, a server it started is stopped along with its supervised workers. A server already running independently is left running. If a different service occupies the chosen port, the launcher refuses to attach or terminate it.

For a built app:

```sh
npm run build
npm run desktop:start
```

Use `LEETANKI_DESKTOP_URL=http://localhost:3001 npm run desktop` to select another local port. This environment variable accepts only HTTP(S) loopback root URLs. Existing HTTPS servers can be attached, but the launcher starts HTTP servers only. Desktop launch configuration is read from the shell environment; server configuration and provider keys still come from the server's `.env`.

The prototype is a source checkout launcher, not an installer or a replacement for the existing server/PostgreSQL/Python dependencies. Packaging, signing, auto-update, OS credential storage and distribution are future work.

## Interface

The external browser includes a bookmarks toolbar and unpacked-extension manager.
See [bookmarks and extensions](browser-tools.md) for controls, persistence,
compatibility limits, and the separate browser-session boundary.

- In Study, Practice and Notes, choose **Browser → Add pane** to dock the existing browser beside, below, or as a tab with other content. Drag the Browser tab to move it; double-click it to maximize or restore. Saved workspace layouts include its position. Closing the pane hides it without closing website tabs. The desktop Show browser button and Ctrl/Cmd+Shift+B reopen it. Native browser and toolbar surfaces follow the visible pane, hide behind app dialogs and during pane dragging, and retain their existing session and page state. Elsewhere, the workspace stays on the left and external browser on the right. Resizing retains input in the original divider, using pointer capture plus native input handlers across the existing views. There is no renderer handoff or temporary overlay. Both pages stay visible and mounted. Missing button metadata on Linux movement does not cancel a drag. Mouse release in either pane, Escape, window blur and a five-second idle timeout finish the drag. Resize updates are coalesced in the main process at roughly 60 Hz; browser-tab controls are rebuilt only when their state changes. The grab area is ten pixels wide. Hiding changes bounds/visibility without remounting pages.
- Google Docs and Sheets materials offer **Edit in browser pane** when an original edit/share URL is saved. The action opens the original document in the existing browser session, reuses an open tab for the same document without reloading unsaved edits, and activates its docked pane. Published links stay read-only; they are never converted into fabricated editing links. **Open in default browser** sends that same original document to the system browser instead of the app pane. Google sign-in and editing permissions belong to the account signed into the desktop browser.
- Browser tabs (up to 32), address entry, back/forward, reload, ChatGPT shortcut, and open-in-default-browser action. The ⓘ connection-info button shows up to twelve deduplicated failed frame/API/WebSocket requests for the current tab, with an optional browser DevTools action. Reports are kept in memory; cookies, headers, query strings and message bodies are never collected. HTTP errors and network failures are distinct; Chromium’s `net::OK` completion status is not an error.
- Browser visibility is tracked separately for dockable workspaces, Cards and all other pages (`desktop/browser-visibility.mjs`), so a pane docked in Notes does not open beside Journal.
- Keyboard-accessible split divider, Ctrl/Cmd+Shift+B to toggle, Ctrl/Cmd+L for the address bar, Ctrl/Cmd+Shift+R to reload the app.
- External links opened by the app go to the browser pane. Login popups and the Google editor's blank-window handoff retain native popup behavior. The browser has a basic link/copy/paste context menu.
- Width and visibility are remembered; browsing URLs and tab history are not saved by our configuration code. Chromium still manages its own cookies/cache/site storage.

The first launch and new tabs open Google; later launches restore the saved browser tabs. The address bar searches Google for plain text such as `google` or `what is base62`; domains such as `google.com` and explicit HTTP(S) URLs navigate directly. The ChatGPT shortcut still opens ChatGPT. Loading an external page is ordinary website use, not an API integration. A ChatGPT subscription is used by signing into its website; no ChatGPT API key is involved. Sign-in, OAuth, anti-bot challenges, DRM, and provider support for embedded Chromium must be tested with the actual account. The app does not bypass those restrictions, spoof browser identity, or strip security headers. Open-in-default-browser remains available when a site does not work.

## Data and security boundaries

`desktop/main.mjs` owns the native views. Only bundled local controls have preloads: the shell exposes narrow commands, the capture chooser exposes source selection, and the native updates window exposes fixed maintenance actions. The app’s `leetanki-desktop://updates` link only opens that native window; it does not grant update privileges to the web page. IPC validates the exact sender WebContents, top frame, and local file URL. External websites receive no preload or desktop IPC API. The local Next.js renderer has a separate sandboxed preload exposing workspace presentation, browser docking geometry/visibility, opening validated original Google document URLs, and a dedicated local terminal bridge (see [terminal panes](terminal-panes.md)), with sender, origin, top-frame and ownership-token validation. It cannot issue the shell’s browser or maintenance commands. No renderer receives Node integration; sandboxing, context isolation and web security stay enabled.

App pages use `persist:leetanki-app`; external websites use `persist:leetanki-browser`. These are separate Electron sessions, and neither uses an installed Chrome profile. Native sign-in popups share the external session when their URL is known; `about:blank` windows inherit their opener's session as required by Chromium. Both remain sandboxed and have no preload. Protocol navigation/address/open-in-default-browser actions only accept HTTP(S), and credential-bearing URLs are rejected.

Profile location is Electron's OS application-data directory under **LeetAnki Desktop** (normally `~/.config/LeetAnki Desktop` on Linux). `workspace.json` stores window bounds/maximization, the last app page, browser tab URLs/order/selection, and pane visibility/ratio. Navigation and layout changes save automatically; normal close flushes the latest state. Invalid state falls back to defaults, and window bounds adapt to current monitors. See [daily-use restoration](desktop-daily-use.md#workspace-restoration). Chromium stores website sessions in this profile. The profile is not included in app backups and should be treated as private browser data. `LEETANKI_DESKTOP_PROFILE` can point to a separate profile for tests.

Saved app data, PDFs, images, attempts, recordings, AI jobs and recall schedules continue to use their existing server storage. Browser-local preferences, unsaved drafts and sign-ins in regular Chrome do **not** transfer automatically. Save work in Chrome before switching. The app's beforeunload handlers are respected on desktop close/reload, with a native confirmation when needed.

## Media, uploads and downloads

File inputs continue to use Chromium's native file picker. Downloads use Electron's Save dialog and continue to fetch from the existing API endpoints; a downloaded file is not automatically executed.

Microphone/camera requests show a native permission prompt. Grants last for the current desktop session and are scoped to the requesting origin. The existing microphone menu, processing graph and recording code remain responsible for device selection and encoding.

Display capture is granted only to the local app's top frame, following a user gesture. Electron 45 reports screen/window/tab sharing as `display-capture`, separately from microphone/camera `media`; both the permission-check and permission-request handlers explicitly allow that permission only for the app session, app WebContents and top frame. External tabs and iframes remain denied. The source chooser lists screen/window thumbnails with an explicit Cancel action. On Linux/Wayland, enumerating sources may open the PipeWire portal first. To record the whole desktop workspace including its browser pane, select the LeetAnki Desktop window or screen. System audio is omitted, preserving microphone-only recording. External browser tabs cannot use this capture handler.

Actual microphone quality, hardware/OS permission prompts and completed screen recordings need a manual check on each supported desktop. macOS distribution would also need appropriate permission descriptions and signing configuration. The prototype's normal web version remains available throughout.

## Verification

- Unit tests cover permitted/blocked URLs, trusted loopback origins, and layout bounds.
- `npm run typecheck` and `npm run lint` continue to cover the web app and desktop source.
- Native smoke mode uses a disposable profile and exits after checking app/browser isolation, separate sessions, hide/show without recreating the app, local-file access denial, core application routes, Monaco and Excalidraw mounting, Web Worker execution and a small Python calculation through the existing Pyodide worker:

```sh
LEETANKI_DESKTOP_PROFILE=/tmp/leetanki-electron-check \
  pnpm exec electron desktop/main.mjs --smoke-test
```

Run against an already started app. This is a real Electron/Chromium check, not a browser iframe simulation. It does not request microphone permission, make AI calls, sign in to websites, or deliberately modify notes/attempts.

Verified on the development machine with Electron 45.1.0: Notes, Study, Cards and Solve loaded; Monaco and Excalidraw mounted; the existing Pyodide worker printed `5` for `print(2 + 3)`; the app and external renderers had no Node/IPC bridge; sessions were separate; layout changes retained the application WebContents. The launcher reused the running server and left it running after exit. ChatGPT’s public page loaded successfully in the isolated browser. Account login, a complete screen/microphone recording, and native save/upload dialogs remain manual compatibility checks.

Divider regression checks exercise pointer-down/movement in the shell renderer, including movement with `buttons: 0`, plus cross-pane native movement/release handlers. They assert that dragging continues, both content views remain drawn throughout and their WebContents IDs stay the same. Loading ChatGPT’s public page is still distinct from successful login or sending a message; the latter can fail at the provider/network level and must not be declared working solely from page load.

### Screen-capture permission regression

`--capture-smoke-test` uses a disposable profile and deliberately captures only the app's own WebContents, avoiding the system desktop picker and microphone. It creates a two-second WebM in memory, decodes replay metadata, stops all tracks, revokes the object URL and discards the clip. Nothing is saved, uploaded or logged as a practice attempt. It additionally verifies that the separate browser session is denied capture even when its URL is on the same loopback origin.

```sh
LEETANKI_DESKTOP_PROFILE=/tmp/leetanki-electron-capture-check \
  node scripts/run-desktop.mjs --capture-smoke-test
```

Verified on Electron 45.1.0/Wayland: a playable 928×918 VP8 WebM was produced and the external view was denied. Selecting a system screen/window and capturing real microphone audio remain manual checks. This regression exists because Electron 45 changed the permission name; permitting only `media` silently denied screen sharing before the source picker.

# Daily desktop use

LeetAnki's Linux application-menu entry opens Electron against a production Next.js release. It does not open a terminal or compile pages when you navigate.

## Install and update

Run `npm run desktop:install` from the project folder. This prepares local editor/PDF/drawing assets, builds the app, and installs **LeetAnki** in the current user's application menu and desktop directory. GNOME may require right-clicking the desktop shortcut and choosing **Allow Launching**. Some GNOME configurations do not display desktop icons; the application-menu entry still works and can be pinned to the dash.

After changing application code, run `npm run desktop:build`, close the existing desktop window, and reopen LeetAnki. Reinstallation is unnecessary unless the project or Node executable moves. `npm run desktop:install -- --skip-build` refreshes shortcuts without rebuilding. The launcher records an absolute Node path so GUI startup does not depend on a terminal loading NVM.

Each successful build goes into `.desktop-builds/release-<timestamp>-<id>`. The `current.json` pointer is replaced only after a successful build. Failed builds do not replace the selected release, and rebuilding does not overwrite files being served by an existing desktop instance. Old releases are retained; with LeetAnki closed, old release directories can be removed to recover disk space. This is a source-based local installation: the repository, dependencies, Node, and PostgreSQL must remain available. It is not a distributable standalone installer.

## What runs

1. The menu entry runs `scripts/launch-desktop.mjs` using the installed absolute Node executable.
2. `run-desktop.mjs --production` reads the selected release and starts `run-app.mjs start` on **http://localhost:3210**, bound to loopback.
3. That supervisor starts the production Next server and the existing AI-insights and daily-journal workers.
4. Once the local health endpoint identifies the expected production release, Electron opens the normal workspace and embedded browser.
5. Closing Electron stops the server/workers started by that launcher. An already running matching server is reused; unrelated services and different releases are never terminated.

`npm run desktop` remains the development command, using port 3000. Production and development have separate Next output directories. Database records and local media are shared. Browser local storage, cookies, and IndexedDB belong to their origin, so moving from port 3000 to 3210 starts a separate set of local preferences/drafts. Save pending drafts in the old workspace before switching. The external browser's persistent profile remains the same.

The launcher does not start PostgreSQL or apply migrations. Keep the existing database service available. AI processing continues to require an explicitly submitted review; installing or launching does not itself submit a review.

## Failure handling

GUI launches write diagnostics to `$XDG_STATE_HOME/leetanki/desktop.log`, or `~/.local/state/leetanki/desktop.log`. The previous launch's log is retained as `desktop.log.previous`. The directory and new log are private to the user. A failed startup shows a native error dialog with **Open log** and **Retry**. CLI launches continue to print diagnostics in the terminal. No environment files or API keys are copied into desktop entries.

## Files

- `desktop/launch-config.mjs`: desktop-entry escaping, release identifiers and server identity checks.
- `scripts/build-desktop.mjs`: asset preparation, separate build, atomic release selection.
- `scripts/install-desktop.mjs`: icon generation and per-user menu/desktop registration.
- `scripts/launch-desktop.mjs`: terminal-free launch, logs, native failure handling.
- `desktop/startup-error.mjs`: local native error dialog; no remote content or renderer bridge.

Window/page/tab restoration and automated Electron updates are separate future improvements. The existing pane ratio and visibility preferences continue to work.

## Verification

The production build uses Next's supported Webpack option because Turbopack currently fails while tracing the Anki environment's system-Python symlink. Tailwind uses its official PostCSS plugin for this build; development retains its existing Turbopack loader. Native smoke checks verify that the production theme/layout styles load, Notes/Study/Cards/Solve render, Monaco and Excalidraw mount, Python executes, renderer isolation holds, pane dragging works, and the terminal-free launcher writes its log and exits cleanly. Desktop entry validation and launcher/server-identity tests cover menu registration and safe reuse.

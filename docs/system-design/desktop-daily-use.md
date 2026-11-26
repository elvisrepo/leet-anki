# Daily desktop use

LeetAnki's Linux application-menu entry opens Electron against a production Next.js release. It does not open a terminal or compile pages when you navigate.

## Install and update

On a clean Linux checkout, run `./scripts/setup-linux.sh` with Node.js 24+ and pnpm 10. If no database is configured, it uses Docker to create PostgreSQL 16 with a generated password, a persistent named volume, and a port bound to `127.0.0.1:5433`. It then installs locked dependencies, applies migrations, seeds the catalog, and invokes the desktop launcher installer. Checkout access is required for the private source repository.

Use `./scripts/setup-linux.sh --web` to skip the desktop launcher. To use an existing database, set `DATABASE_URL` in `.env` before running setup. Keep that file and your database volume with the installation. For a database you already run separately, start it before opening LeetAnki.

For an initialized checkout, `pnpm desktop:install` prepares local editor, PDF, and drawing assets, builds the app, and adds a per-user application-menu entry. GNOME may require right-clicking the desktop shortcut and choosing **Allow Launching**. The application-menu entry also works on desktops that hide shortcut icons.

After changing application code, run `npm run desktop:build`, close the existing desktop window, and reopen LeetAnki. Reinstallation is unnecessary unless the project or Node executable moves. `npm run desktop:install -- --skip-build` refreshes shortcuts without rebuilding. The launcher records an absolute Node path so GUI startup does not depend on a terminal loading NVM.

Each successful build goes into `.desktop-builds/release-<timestamp>-<id>`. The `current.json` pointer is replaced only after a successful build. Failed builds do not replace the selected release, and rebuilding does not overwrite files being served by an existing desktop instance. Old releases are retained; with LeetAnki closed, old release directories can be removed to recover disk space. This is a source-based local installation: the repository, dependencies, Node, and PostgreSQL must remain available. It is not a distributable standalone installer.

## Standalone installer option

A packaged Linux release such as a `.deb` could bundle Electron, the production Next.js server, its workers, and the generated editor and PDF assets. For a setup that a non-developer can use, it would also need a first-run flow that initializes and migrates a local PostgreSQL instance or connects to a user-supplied database. Runtime data and secrets need their own per-user locations so updates can replace application files while preserving data. The release would need clean-machine install, update, and recovery tests before distribution.

The source setup is the current distribution path. A Windows or macOS desktop package would need separate native builds, platform-specific installers, and testing on those systems.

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

## Workspace restoration

Reopening LeetAnki restores normal window size/position, maximized state, the last app page, browser tab URLs/order/selection, and browser-pane width/visibility. The main process saves this in the profile's `workspace.json`; it is separate from your database, notes and recordings. App locations are relative paths, so the saved page can also work when changing local ports. Browser tab history, separate login popups and in-progress recordings are not restored. Recording and timer controls still require an explicit start.

State is saved after navigation and layout changes, with a short debounce, then flushed on normal close. Writes are serialized and replace the previous file atomically. Invalid or oversized files use defaults; existing pane-only files migrate automatically. Only supported app pages and HTTP(S) browser tabs are restored. Window bounds are fitted to current monitors; the desktop compositor may control exact positioning, especially on Wayland.

Implementation lives in `desktop/workspace-state.mjs`, `desktop/workspace-store.mjs` and the Electron main process. `npm run test:desktop-workspace` tests two real launches with a disposable profile and an existing production build. It checks real client-side page navigation, two ordered tabs with the first selected, a closed tab, a hidden pane, resized window bounds and maximization. It edits no user documents. Automated Electron updates remain a separate future improvement.

## Verification

The production build uses Next's supported Webpack option because Turbopack currently fails while tracing the Anki environment's system-Python symlink. Tailwind uses its official PostCSS plugin for this build; development retains its existing Turbopack loader. Native smoke checks verify that the production theme/layout styles load, Notes/Study/Cards/Solve render, Monaco and Excalidraw mount, Python executes, renderer isolation holds, pane dragging works, and the terminal-free launcher writes its log and exits cleanly. Desktop entry validation and launcher/server-identity tests cover menu registration and safe reuse.

## Updates and rollback from the app

Use **Settings → Desktop app → Open desktop updates**, or the native shell's **Updates** button. **Build update** builds local source and retains the previous production build. **Use previous release** selects that retained build. Reopen LeetAnki to use either selection. `npm run desktop:rollback` is the terminal fallback. See [desktop updates and recovery](desktop-updates.md) for compatibility checks and the limits of web-build rollback.

## Health and diagnostic logs

Open **Settings → Desktop app** for database, worker, disk and release checks. The native desktop tools also have a **Health check** tab and **Open diagnostic log** action, accessible even if the web Settings page cannot render. See [desktop health checks](desktop-health.md).

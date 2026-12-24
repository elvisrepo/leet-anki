# Desktop versions, updates and recovery

For installed Windows releases, see [Windows installation and updates](windows-desktop.md).

## Purpose

The Linux source launcher can build a new production version or reopen a previous working build from the native desktop window.

## User flow

Open **Settings → Desktop app** to see the running app version/build and Electron/Chromium versions. **Open desktop updates** opens a native window with full version information, selected/previous builds, progress, bounded build output and cancellation. The shell's **Updates** button and **Workspace → Desktop updates & recovery** also open it, so recovery remains accessible if a web page breaks.

**Build update** builds the source currently in the project folder. It prepares local assets and runs the existing production build. The current workspace remains open. On success the new build is selected, and the previously selected complete build is retained. Close and reopen LeetAnki when ready to use the selection. There is no automatic restart that could interrupt a recording or draft.

**Use previous release** atomically swaps the selected and previous builds. It does not delete either build. After swapping, reopen the app. Rollback checks the recorded dependency/Node compatibility fingerprint and refuses a known mismatch. Older releases created before fingerprints existed can be selected if their build files remain present, but their compatibility cannot be verified from metadata.

The command-line equivalents remain available:

```sh
npm run desktop:build
npm run desktop:rollback
```

## Release storage and guarantees

`.desktop-builds/current.json` holds the selected release and a flat `previous` descriptor. Each descriptor records build identifier, build time, project version, Git revision (local changes may be included), and a runtime compatibility fingerprint. The fingerprint covers dependencies, the lockfile, platform/architecture, and Node major version. Ordinary source/script changes do not invalidate compatibility.

A build becomes selectable only when Next.js has produced its `BUILD_ID`. The release selection is written to a temporary file and renamed atomically. Failed builds do not replace the selection. Build/update/rollback commands share an OS `flock` lock on Linux, including CLI commands; concurrent commands fail clearly. The OS releases the lock when the process exits or crashes, so no stale-lock cleanup UI is necessary.

Cancellation supervises the build child and waits for it to stop. If cancellation happens after selection has already completed, the selected-release display remains authoritative. Closing the main window while building offers to keep it open or cancel the build before closing; existing unsaved-work/recording close protection still applies afterwards.

## Privilege boundary

The Next.js app and external browser pages still have no Node integration or privileged update bridge. A local app link (`leetanki-desktop://updates`) can only request that Electron open its native window. It cannot supply shell commands or start a build. External websites cannot invoke this desktop action.

Only the bundled `updates.html` gets `updates-preload.cjs`. The main process checks the exact sender, top frame, and file URL for every update IPC call. It accepts only fixed build, rollback, cancel and open-log actions. A separate guarded diagnostic call reads the authenticated local health endpoint; see [desktop health checks](desktop-health.md). The Node executable comes from the existing trusted launcher, and child-process arguments are fixed. No shell command text comes from a page. Build output is rendered as plain text and capped at 30 KB in memory.

## Scope and limits

This flow does not fetch Git changes, install packages, run migrations, or upgrade Electron/Chromium. Electron security updates still require deliberately updating the pinned dependency, installing it and restarting the desktop host. Build rollback covers the compiled web app only. Native desktop source, worker source, dependencies, database contents, PDFs and recordings remain at their existing locations and versions. It is not a database restore or a complete source-code rollback.

Source installations still depend on the project folder, installed Node/dependencies, Linux `flock`, and the existing PostgreSQL service. After a successful build, older build directories are removed. The selected build, the previous one and any build the open app is serving are kept; if a running server cannot be identified, nothing is removed.

## Implementation and verification

- `desktop/releases.mjs`: manifest validation, compatibility, complete-build checks, atomic promotion/swap.
- `scripts/build-desktop.mjs`: OS lock, asset preparation/build/cancellation, release selection.
- `desktop/updates.mjs`: supervised build process, progress/output and cancellation.
- `desktop/updates.html`, `.js`, `.css`, `updates-preload.cjs`: native maintenance interface.
- `components/settings-desktop.tsx`: Settings entry and version information.

Tests use temporary release folders and child-process fixtures for promotion, failed promotion, rollback, malformed manifests, missing files, compatibility mismatch, overlapping actions and cancellation. A real production build verifies the integration. Native Electron smoke checks open the update window through the actual Settings link, verify versions, reject unknown actions, and confirm app/external pages have no maintenance bridge.

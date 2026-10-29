# How the Electron application works

Current local architecture, checked against the source on 29 October 2026. This records the explanation from our discussion and adds the concrete runtime/storage boundaries.

## Explanation from the discussion

**Electron is the desktop window around our application.** The same project powers both the web and desktop versions.

When you run `npm run desktop`:

1. It connects to your running local Next.js server, or starts it and the background workers.
2. Electron loads our app into one pane.
3. A separate Chromium browser pane displays Google, ChatGPT, or other websites.

The pieces still run separately:

| Piece | Where it runs |
| --- | --- |
| Notes, Solve, Study, editors and diagrams | Inside Electron’s app pane |
| APIs, saving, AI reviews and daily-journal worker | Local Node.js processes |
| Saved notes, cards and progress | PostgreSQL |
| PDFs and recordings | Your existing local folders |
| Website logins and browser preferences | Electron’s own profile |

So **the whole interface is available inside Electron**, but we haven’t packaged the server, database, and dependencies into a standalone installer. Closing Electron doesn’t delete your saved data. It also doesn’t automatically put anything in the cloud or sync devices.

Next, I’d make it comfortable for daily use:

1. **One-click launch:** application-menu entry and desktop icon.
2. **Production mode:** use the built app so normal use avoids development compilation delays.
3. **Workspace restoration:** remember window size, last app page, and browser tabs.
4. **Update process:** keep Electron and Chromium security fixes current.

**I’d combine the first two next:** click the LeetAnki icon and open the production app without a terminal.

## Runtime boundaries in more detail

The desktop prototype is an additional host for the existing UI. It does not copy the database or turn every feature into an Electron main-process feature.

| Runtime / storage | Responsibility | Source |
| --- | --- | --- |
| Desktop launcher, Node.js | Identifies the app through `/api/desktop/health`; reuses it or starts the existing supervisor; starts Electron | [run-desktop.mjs](../../scripts/run-desktop.mjs) |
| Electron main process | Owns the window, views, browser controls, permissions, source selection, and downloads | [main.mjs](../../desktop/main.mjs) |
| Bundled desktop controls | Expose narrow IPC commands through a preload; external websites do not receive this bridge | [preload.cjs](../../desktop/preload.cjs) |
| App renderer | Loads the same React app over loopback HTTP(S), usually `http://localhost:3000` | [layout.tsx](../../app/layout.tsx), [main.mjs](../../desktop/main.mjs) |
| App Web Workers | Run Python through Pyodide and perform Python language analysis through Pyright | [python-runner.ts](../../lib/python-runner.ts), [python-language-client.ts](../../lib/python-language-client.ts) |
| External browser renderers | Browse real websites through HTTP(S), with an independent persistent session | [main.mjs](../../desktop/main.mjs), [policy.mjs](../../desktop/policy.mjs) |
| Next.js Node.js process | Renders pages, validates Server Actions, serves APIs/assets, and saves/loads application data | [app/](../../app/), [queries.ts](../../lib/queries.ts) |
| AI insights Node.js worker | Claims jobs from PostgreSQL and makes explicitly requested Gemini reviews | [ai-insights-worker.ts](../../scripts/ai-insights-worker.ts) |
| Daily-journal Node.js worker | Ensures one current-day journal in the configured timezone; checks every minute while running | [daily-journal-worker.ts](../../scripts/daily-journal-worker.ts), [daily-journal.ts](../../lib/daily-journal.ts) |
| PostgreSQL service | Stores notes/journal blocks, images, cards, schedules, progress, attempts, reference/search index, and AI jobs/results | [schema.ts](../../lib/db/schema.ts) |
| PDF directory | Original uploaded book/material PDF bytes; default `media/study/`, overridable with `STUDY_PDF_DIR` | [study-storage.ts](../../lib/study-storage.ts) |
| Recording directory | Replay media; default `media/attempt-recordings/`, overridable with `ATTEMPT_RECORDING_DIR` | [recording-storage.ts](../../lib/recording-storage.ts) |
| Database dump directory | Database backups; default `backups/`; replay files need their own backup | [db-backup.ts](../../lib/db-backup.ts) |
| Electron profile | Chromium cookies/cache/site storage plus `workspace.json` window/page/tab/pane restoration state; normally `~/.config/LeetAnki Desktop` on Linux | [main.mjs](../../desktop/main.mjs) |

The Next.js server, AI worker and daily-journal worker are separate children of [run-app.mjs](../../scripts/run-app.mjs). PostgreSQL is a separately running service; the desktop launcher does not start it or apply migrations.

Browser-local drafts are recovery data for their own browser/tab context. They do not replace saving to PostgreSQL and do not automatically transfer from Chrome into Electron.

## Launching and closing

- `npm run desktop` prepares the local editor/PDF/drawing assets and uses development mode if it must start a server.
- `npm run build` followed by `npm run desktop:start` uses a production build if it must start a server. Both launch modes reuse an already running identified app at the chosen URL, regardless of that server’s mode.
- Closing Electron stops a server/worker supervisor started by that desktop launcher. An independently running server is left running.
- PostgreSQL and saved files remain on disk. Background tasks require their worker processes to remain running; closing a desktop-owned supervisor stops those tasks until the next launch.
- `.env` configures the server/workers, including database and provider access. API keys are not provided to external browser websites.

## External connections and device scope

The app view talks to the local server. The browser pane talks directly to user-selected websites through the computer’s network. Gemini calls come from the review worker after explicit generation. The Python runtime may download Pyodide from jsDelivr; problem content and optional integrations keep their existing network paths.

There is currently no cloud deployment or cross-device synchronization. Another device’s Electron installation would have its own profile and local server/database setup. Sharing data between devices would require a separately designed hosted service or synchronization feature.

## Diagrams and implementation notes

- [Interactive desktop architecture](desktop-architecture.html)
- [Editable diagram specification](desktop-architecture.architecture.json)
- [Full C4 model](workspace.dsl)
- [Desktop implementation, permissions and verification](desktop-browser.md)

The overview groups both background workers to keep the main diagram readable; the C4 model represents them separately. Optional integrations and detailed editor internals are expanded in the full model and existing feature documents.

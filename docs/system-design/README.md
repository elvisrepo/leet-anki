# LeetAnki system design

[workspace.dsl](workspace.dsl) is a standalone [Structurizr DSL](https://docs.structurizr.com/dsl/language) model of the application. It includes the current Electron runtime, daily-journal worker, local PDF storage and Gemini solution insights (updated 2026-10-29).

[Interactive desktop architecture](desktop-architecture.html) shows the local Electron/server/storage boundaries and external connections. Its [editable JSON source](desktop-architecture.architecture.json) can regenerate the standalone diagram.

[How Electron works and where each piece runs](electron-runtime-explained.md) preserves the explanation from our discussion, the runtime/storage tables, launch/shutdown behavior and current packaging limits. [Desktop implementation](desktop-browser.md) covers sessions, permissions, recording and verification.

[Obsidian-like notes and links](obsidian-like-notes.md) documents the notes implementation, storage, link lifecycle, sidebar, and current performance assessment.

[Journal workspace](journal-workspace.md) covers timeline organization, tags, pins, navigation, and autosave.

[Study workspace](study-workspace.md) documents PDF books, video/course resources, chapter notes, annotations, source references, and PDF-inclusive JSON backups.

[AI solution insights](ai-solution-insights.md) documents the Gemini review feature: purpose, saved-code/sketch inputs, integration choices, worker queue, result contracts, credentials, backups, delivery stages, and acceptance checks. Audio and transcription are outside its scope.

| View | Scope |
| --- | --- |
| `C1-SystemContext` | Learner, maintainer, application, and external integrations |
| `C2-Containers` | Browser UI, Electron desktop, Next.js server, browser/Node.js workers, PostgreSQL, file stores and maintenance CLI |
| `C3-Browser` | Study sessions, Monaco, language/execution bridges, Excalidraw, recording, journal, and settings |
| `C3-Desktop` | Native coordinator, app view, external browser pane, local backend and profile boundaries |
| `C3-Server` | Request gate, pages, Server Actions, HTTP routes, study rules, persistence, content, recordings, backups, and reminders |
| `C3-AIInsights` | Durable review worker, application rubric/validation, and Gemini adapter |
| `Runtime-Python` | Browser-local code analysis/execution and separate draft persistence |
| `Runtime-LogAttempt` | Attempt logging, scheduling, transactional progress updates, and list-aware dashboard refresh |
| `Runtime-AIInsights` | Explicit submission, frozen input/job persistence, leased worker execution, Gemini review, and saved result polling |
| `Runtime-Desktop` | Desktop initialization, same-server app loading, separate website browsing and local profile persistence |
| `Deployment-Local` | Local browser/Electron/Node.js processes, Docker PostgreSQL, PDFs, recordings, dumps and profile |

C4 levels 1–3 describe architecture; implementation details remain in the source files below. Browser workers are runtime boundaries delivered with the same application build. The AI worker is a separate Node.js process from the same repository using PostgreSQL for durable jobs, not another HTTP service. The local deployment view includes both Node.js workers supervised alongside Next.js and the optional Electron processes.

## Important boundaries

- Electron hosts the same UI over loopback HTTP(S); Next.js, both background workers and PostgreSQL remain separate processes/services. The browser pane connects directly to external websites and uses a separate session. Desktop is currently launched from the source checkout; it is not an all-in-one installer or a cloud/synchronization layer.
- The daily-journal worker prepares the current local day while running. It does not backfill missed days or overwrite existing writing.

- Canonical problems have one shared progress record. NeetCode 150 and Blind 75 are memberships over those problems. List selection scopes the roadmap and new recommendations; scheduled reviews, study activity, and streaks remain global.
- Python Run/Debug and Pyright analysis execute in browser workers. Worker entry scripts are self-hosted; the execution worker downloads Pyodide from jsDelivr. Optional Python Tutor visualization sends code to that external site.
- The AI review sends saved solution text and sketch images to Google only after explicit generation. The API key stays in server/worker configuration. Reviews do not require recordings or automatically change outcomes/schedules. Frozen request inputs, bounded sketch bytes, and versioned results live in PostgreSQL; JSON restores must remap attempt references and must not restart pending paid requests.
- PostgreSQL stores structured study data, journal image bytes, and recording metadata. Current replay files live in `media/attempt-recordings/` by default; legacy recordings can still have database-backed bytes.
- Database dumps live in `backups/` by default. A PostgreSQL dump does not include current replay files; those must be copied separately.
- Maintenance commands reuse application modules and access their dependencies directly. They do not represent additional HTTP services.
- `vercel.json` configures an optional daily reminder trigger at 16:00 UTC. Email requires Resend configuration. The HTTP trigger remains subject to the global optional passcode gate and its additional optional `CRON_SECRET` check; a host scheduler can run the reminder CLI instead.
- The deployment view documents the repository's local setup. The Vercel Cron configuration is not evidence of a complete production deployment topology.

## Source references

| Responsibility | Source |
| --- | --- |
| Desktop shell and launcher | [desktop/](../../desktop/), [run-desktop.mjs](../../scripts/run-desktop.mjs), [run-app.mjs](../../scripts/run-app.mjs) |
| Daily journal worker | [daily-journal-worker.ts](../../scripts/daily-journal-worker.ts), [daily-journal.ts](../../lib/daily-journal.ts) |
| Page rendering and HTTP routes | [app/](../../app/) |
| Mutations, attempt transactions, login/logout | [app/actions.ts](../../app/actions.ts), [proxy.ts](../../proxy.ts) |
| Database queries and schema | [lib/queries.ts](../../lib/queries.ts), [lib/db/](../../lib/db/) |
| Problem lists and catalog | [lib/problem-lists.ts](../../lib/problem-lists.ts), [seed/](../../seed/) |
| Study rules and rollups | [lib/scheduler.ts](../../lib/scheduler.ts), [lib/sm2.ts](../../lib/sm2.ts), [lib/roadmap.ts](../../lib/roadmap.ts), [lib/calendar.ts](../../lib/calendar.ts), [lib/analytics.ts](../../lib/analytics.ts) |
| Browser workspaces and editors | [components/](../../components/), [lib/monaco-editor.ts](../../lib/monaco-editor.ts) |
| Python language intelligence | [lib/python-language-client.ts](../../lib/python-language-client.ts), [lib/python-language-source.ts](../../lib/python-language-source.ts), [scripts/prepare-python-language.mjs](../../scripts/prepare-python-language.mjs) |
| Python execution and replay debugger | [lib/python-debug.ts](../../lib/python-debug.ts), [lib/python-runner.ts](../../lib/python-runner.ts), [public/python-debug-worker.js](../../public/python-debug-worker.js), [public/python-debug-driver.py](../../public/python-debug-driver.py), [public/pyodide-worker.js](../../public/pyodide-worker.js) |
| External visualization | [lib/python-tutor.ts](../../lib/python-tutor.ts), [components/python-tutor-dialog.tsx](../../components/python-tutor-dialog.tsx) |
| Recording files and database dumps | [lib/recording-storage.ts](../../lib/recording-storage.ts), [lib/db-backup.ts](../../lib/db-backup.ts), [scripts/](../../scripts/) |
| Statement cache and reminders | [lib/leetcode.ts](../../lib/leetcode.ts), [lib/reminders.ts](../../lib/reminders.ts), [vercel.json](../../vercel.json) |

## Validation

From the repository root, using the consolidated Structurizr tooling:

```sh
docker run --rm --network none \
  -v "$PWD/docs/system-design:/workspace:ro" \
  structurizr/structurizr:latest \
  validate -w /workspace/workspace.dsl
```

The updated file has been parsed and validated with the locally installed consolidated Structurizr image. View identifiers are stable so future model changes can preserve manually adjusted layouts in a Structurizr workspace.


The desktop overview is generated with the archify skill from its JSON specification. The delivered HTML passes all nine showcase artifact checks with zero errors/warnings; browser containment was checked at 1440×900, 1600×1000, 1920×1080 and 2048×1320. Light/dark endpoint screenshots were inspected. See the [delivery receipt](desktop-architecture.receipt.json) and [browser evidence](desktop-architecture.visual-check.json). Runtime-role colors distinguish frontend, backend, storage and external websites; the dark-panel presentation follows the application's dark-theme direction.

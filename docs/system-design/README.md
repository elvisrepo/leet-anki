# LeetAnki system design

[workspace.dsl](workspace.dsl) is a standalone [Structurizr DSL](https://docs.structurizr.com/dsl/language) model of the application as implemented on 2026-10-23.

[Obsidian-like notes and links](obsidian-like-notes.md) documents the notes implementation, storage, link lifecycle, sidebar, and current performance assessment.

[Journal workspace](journal-workspace.md) covers timeline organization, tags, pins, navigation, and autosave.

[Study workspace](study-workspace.md) documents PDF books, video/course resources, chapter notes, annotations, source references, and PDF-inclusive JSON backups.

| View | Scope |
| --- | --- |
| `C1-SystemContext` | Learner, maintainer, application, and external integrations |
| `C2-Containers` | Browser UI, Next.js server, Python workers, PostgreSQL, file stores, and maintenance CLI |
| `C3-Browser` | Study sessions, Monaco, language/execution bridges, Excalidraw, recording, journal, and settings |
| `C3-Server` | Request gate, pages, Server Actions, HTTP routes, study rules, persistence, content, recordings, backups, and reminders |
| `Runtime-Python` | Browser-local code analysis/execution and separate draft persistence |
| `Runtime-LogAttempt` | Attempt logging, scheduling, transactional progress updates, and list-aware dashboard refresh |
| `Deployment-Local` | Documented local browser/Node.js processes, Docker PostgreSQL, and host data directories |

C4 levels 1–3 describe architecture; implementation details remain in the source files below. Browser workers are runtime boundaries delivered with the same application build, rather than independently deployed backend services. Component boundaries describe responsibilities inside the existing application, not proposed microservices.

## Important boundaries

- Canonical problems have one shared progress record. NeetCode 150 and Blind 75 are memberships over those problems. List selection scopes the roadmap and new recommendations; scheduled reviews, study activity, and streaks remain global.
- Python Run/Debug and Pyright analysis execute in browser workers. Worker entry scripts are self-hosted; the execution worker downloads Pyodide from jsDelivr. Optional Python Tutor visualization sends code to that external site.
- PostgreSQL stores structured study data, journal image bytes, and recording metadata. Current replay files live in `media/attempt-recordings/` by default; legacy recordings can still have database-backed bytes.
- Database dumps live in `backups/` by default. A PostgreSQL dump does not include current replay files; those must be copied separately.
- Maintenance commands reuse application modules and access their dependencies directly. They do not represent additional HTTP services.
- `vercel.json` configures an optional daily reminder trigger at 16:00 UTC. Email requires Resend configuration. The HTTP trigger remains subject to the global optional passcode gate and its additional optional `CRON_SECRET` check; a host scheduler can run the reminder CLI instead.
- The deployment view documents the repository's local setup. The Vercel Cron configuration is not evidence of a complete production deployment topology.

## Source references

| Responsibility | Source |
| --- | --- |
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

The file has been parsed and validated with Structurizr v2026.06.28. View identifiers are stable so future model changes can preserve manually adjusted layouts in a Structurizr workspace.

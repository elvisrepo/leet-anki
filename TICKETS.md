# LeetAnki — Ticket List

Derived from [PLAN.md](./PLAN.md) · Created 2026-10-16
Legend: **Size** S ≤ 2h · M ≤ 1d · L > 1d — **Status** `open` / `in progress` / `done`
Open questions (Q1–Q6) refer to PLAN.md §15.

**As-built deviations:** Next.js 16.4 (not 15) — middleware is `proxy.ts`; UI hand-rolled with Tailwind v4 + `clsx`/`tailwind-merge` (no shadcn); `videoUrl` became `neetcodeUrl`; `cacheComponents` disabled (always-live rendering with `force-dynamic`); local Postgres runs in Docker (`leet-anki-db`, port 5433) instead of compose.

## Summary

| ID | Phase | Title | Depends on | Size | Status |
| --- | --- | --- | --- | --- | --- |
| T001 | 0 | Project scaffold (Next.js + TS + Tailwind) | — | M | done |
| T002 | 0 | Database setup (Drizzle + Postgres + schema) | T001 | S | done |
| T003 | 0 | Author `seed/problems.json` (150 problems) | T002 | L | done |
| T004 | 0 | Author `seed/roadmap.json` (positions + edges) | T002 | S | done |
| T005 | 0 | Idempotent seed script | T003, T004 | S | done |
| T006 | 0 | Vitest + seed integrity test + CI | T001, T005 | S | done |
| T101 | 1 | Passcode gate proxy (Q1) | T001 | S | done |
| T102 | 1 | `lib/dates.ts` study-day helpers + tests (Q4) | T001 | S | done |
| T103 | 1 | `lib/scheduler.ts` pure engine + exhaustive tests (Q3) | T002, T102 | M | done |
| T104 | 1 | `lib/streaks.ts` + tests | T102 | S | done |
| T105 | 1 | Problems list page (table, filters, search) | T002, T005 | M | done |
| T106 | 1 | Problem detail page (rate panel, notes, history) | T107 | M | done |
| T107 | 1 | Server actions: `logAttempt`, `updateNotes`, `updateSettings` | T103 | S | done |
| T108 | 1 | Today queue API + recommendation logic (Q6) | T103 | M | done |
| T109 | 1 | Review session page (queue flow, shortcuts, summary) | T106, T108 | M | done |
| T110 | 1 | Basic dashboard (ProgressCard, TodayQueue, streaks) | T107, T108 | M | done |
| T111 | 1 | Deploy to Vercel + Neon (Q2) | T101, T110 | S | open |
| T201 | 2 | Roadmap graph component (React Flow, static layout) | T004, T005 | M | done |
| T202 | 2 | Roadmap node states wired to DB | T201, T110 | S | done |
| T203 | 2 | Topic side panel + "filter problems" action | T202, T105 | S | done |
| T204 | 2 | Calendar widget (month grid, day states) | T104, T110 | M | done |
| T205 | 2 | StreakPanel + countdown-to-midnight widget | T104 | S | done |
| T206 | 2 | Dashboard layout finalization (match screenshot ≥1280px) | T201–T205 | M | done |
| T301 | 3 | Interactive month calendar (navigation, data wiring) | T204 | M | done |
| T302 | 3 | Streak & study-day hardening (edge-case tests) | T104, T301 | S | done |
| T303 | 3 | Analytics page (5 charts from `attempts`) | T110 | M | done |
| T304 | 3 | Export / import JSON round-trip | T103 | S | done |
| T401 | 4 | Reminders (email via Resend and/or PWA push) (Q5) | T111 | M | done |
| T402 | 4 | Mobile responsive + tab navigation | T206 | S | done |
| T403 | 4 | Mock interview mode (random, timer, no hints) | T109 | M | done |
| T404 | 4 | Pattern mastery scores + random review mode | T303 | S | done |
| T405 | 4 | SM-2/FSRS scheduler behind feature flag | T103, T304 | L | done |

**Critical path:** T001 → T002 → T003 → T005 → T102 → T103 → T107 → T110 → T206.
**Phase 1 exit criterion:** app is usable daily even if everything in Phases 2–4 is skipped.

---

## Phase 0 — Scaffold & seed

### T001 — Project scaffold
- **Scope:** `create-next-app` (Next.js 15, App Router, TS); Tailwind v4; shadcn/ui init; dark theme default; lint + typecheck scripts; base layout shell.
- **Acceptance:**
  - [x] `pnpm dev` boots a styled page; `pnpm lint` and `pnpm typecheck` pass
  - [x] Dark theme applied by default

### T002 — Database setup
- **Scope:** Drizzle + local Postgres (Docker compose); write `lib/db/schema.ts` for `topics`, `problems`, `progress`, `attempts`, `settings` (PLAN.md §4); generate + apply migration; seed single settings row.
- **Acceptance:**
  - [x] Migration applies cleanly on fresh DB; indexes present (`progress.next_review_date`, `attempts.study_date`)
  - [x] Settings row `id=1` exists after seed

### T003 — Author `seed/problems.json` (150 problems)
- **Scope:** All 150 entries: `slug, title, difficulty, topic, order, leetcodeUrl, videoUrl?, isPremium, patternTags[]`, sourced from the public NeetCode 150 list. Split by topic if it helps review.
- **Acceptance:**
  - [x] 150 rows; difficulty split 28/101/21; per-topic counts match PLAN.md §10 table (Stack 6 / Backtracking 10 corrected)
  - [x] Every row has a unique slug and a LeetCode URL; premium problems flagged

### T004 — Author `seed/roadmap.json`
- **Scope:** Node positions matching the screenshot layout + edge list; verify edges against neetcode.io/roadmap (PLAN.md §8 draft).
- **Acceptance:**
  - [x] All 18 topics present with x/y; no orphan topics without an edge path from Arrays & Hashing (except verified roots)
  - [ ] Edges reviewed against live NeetCode roadmap (draft — review together with T201)

### T005 — Idempotent seed script
- **Scope:** `seed/seed.ts` upserts by slug; safe to re-run; loads topics → problems → settings.
- **Acceptance:**
  - [x] Running twice produces no duplicates; updates reflect edits to JSON

### T006 — Vitest + seed integrity test + CI
- **Scope:** Vitest setup; seed integrity test (counts, enums, unique slugs, URL presence); GitHub Actions workflow: lint + typecheck + tests.
- **Acceptance:**
  - [x] `pnpm test` fails if any count/slug/URL check breaks (54 tests across 4 files)
  - [ ] CI runs on push and is green (workflow added at `.github/workflows/ci.yml`; unverified until repo has a remote)

---

## Phase 1 — Core loop MVP

### T101 — Passcode gate proxy (Q1)
- **Scope:** `proxy.ts` (Next 16's middleware successor) checking cookie against `APP_PASSCODE`; minimal login page; everything behind gate.
- **Acceptance:**
  - [x] Unauthenticated requests redirect to login; correct passcode grants access; wrong passcode rejected (gate auto-disabled when `APP_PASSCODE` unset, for local dev)

### T102 — `lib/dates.ts` study-day helpers + tests (Q4)
- **Scope:** `todayInTz(timezone)`, `addDays`, `isDue`, `isOverdue`, formatting helpers; all date math goes through this module (DATE-only semantics).
- **Acceptance:**
  - [x] Unit tests cover timezone conversion and month boundaries
  - [x] No raw `new Date()` date-comparisons elsewhere in codebase (grep check; `Date.now()` only used for countdown ticking)

### T103 — `lib/scheduler.ts` pure engine + exhaustive tests (Q3)
- **Scope:** Pure `schedule()` per PLAN.md §5.6 contract: ladder lookup, streak update, status derivation. Fail behavior per Q3 decision.
- **Acceptance:**
  - [x] Table-driven tests: all 4 outcomes × streak 0–5; first attempt; overdue reschedule; same-day re-attempt; fail reset
  - [x] Zero I/O in module; verified by import inspection

### T104 — `lib/streaks.ts` + tests
- **Scope:** Current/best streak from `attempts.study_date` (DISTINCT dates); today-empty rule (PLAN.md §6).
- **Acceptance:**
  - [x] Tests: gap breaks streak, today-empty does not, best streak across month boundary

### T105 — Problems list page
- **Scope:** Table (title, topic, difficulty, status, next review, streak); filters: topic, difficulty, status, due today, overdue, mastered; search by title + pattern tags.
- **Acceptance:**
  - [x] All 150 visible; each filter composes with search; due/overdue filters agree with `next_review_date`

### T106 — Problem detail page
- **Scope:** Header (title, difficulty, topic, LeetCode + video links, premium badge); rate-attempt panel (4 outcomes + optional note/duration); schedule card; notes editor (insight, mistake, pattern tags, freeform); attempt history timeline.
- **Acceptance:**
  - [x] Rating an outcome updates schedule card and history without reload (verified end-to-end via server action)
  - [ ] Notes persist and are searchable from T105 (persistence done; notes not included in list search yet)

### T107 — Server actions: `logAttempt`, `updateNotes`, `updateSettings`
- **Scope:** Actions wrap scheduler + DB writes transactionally (attempt insert + progress update atomically). Single-writer invariant.
- **Acceptance:**
  - [x] Attempt row and progress row always consistent (single transaction; upsert coalesce verified via live action call)
  - [x] Revalidation refreshes queue/dashboard

### T108 — Today queue API + recommendations (Q6)
- **Scope:** `GET /api/queue/today`: due reviews (`next_review_date <= today`, cap per settings) + new recommendations (roadmap order, `daily_new_target`).
- **Acceptance:**
  - [x] Caps respected; ordering correct; no solved problem recommended as "new"

### T109 — Review session page
- **Scope:** One-card-at-a-time queue, progress counter, per-problem rate → next, keyboard shortcuts 1–4, end summary (reviewed N, next-due spread).
- **Acceptance:**
  - [x] Completing the queue reschedules every problem; summary numbers match attempts logged
  - [x] Keyboard-only flow possible (1–4 rate, `s` skip)

### T110 — Basic dashboard
- **Scope:** ProgressCard (E/M/H solved, total + completion ring, topic dropdown placeholder) + TodayQueue + streak counts. Simple layout, screenshot fidelity deferred to T206.
- **Acceptance:**
  - [x] Counts match DB; "Start review session" leads to T109

### T111 — Deploy to Vercel + Neon (Q2)
- **Scope:** Provision Neon, run migrations + seed against it, deploy, set env vars (`APP_PASSCODE`, `DATABASE_URL`, timezone).
- **Acceptance:**
  - [ ] Production URL loads behind passcode; logging an attempt persists across deploys

---

## Phase 2 — Roadmap graph + dashboard finalization

### T201 — Roadmap graph component
- **Scope:** `@xyflow/react` canvas; custom TopicNode (title bar, progress underline); static positions from `roadmap.json`; draggable-disabled, zoom/pan.
- **Acceptance:**
  - [x] All 18 nodes + edges render matching the screenshot layout

### T202 — Node states wired to DB
- **Scope:** grey/blue/green + orange overdue badge per PLAN.md §8; live from topic rollups.
- **Acceptance:**
  - [x] Changing a problem's status recolors its node without redeploy

### T203 — Topic side panel
- **Scope:** Click node → stats (solved/total, due count, next recommended) + "filter problems" deep-link into T105.
- **Acceptance:**
  - [x] Panel numbers match filtered problems list exactly

### T204 — Calendar widget (dashboard)
- **Scope:** Month grid with day states per PLAN.md §7.4 (today, studied, due-not-cleared, future, missed, selected).
- **Acceptance:**
  - [x] States match attempt data on seeded history; red dashed ring appears only for days with uncleared dues

### T205 — StreakPanel + countdown widget
- **Scope:** Current/best streak tiles; live countdown to local midnight ("14:21:26 left" per screenshot).
- **Acceptance:**
  - [x] Countdown ticks every second and resets at midnight in configured TZ

### T206 — Dashboard layout finalization
- **Scope:** Left ~65% roadmap / right widget column; top bar; spacing, typography, colors to match the screenshot reference at ≥1280px.
- **Acceptance:**
  - [x] Side-by-side comparison with screenshot passes (layout, not pixel-perfect); no horizontal overflow

---

## Phase 3 — Calendar, streaks, analytics, backup

### T301 — Interactive month calendar
- **Scope:** Month navigation, day drill-down (click day → attempts/due list), full data wiring for all states.
- **Acceptance:**
  - [x] Navigate across 12 months without errors; day detail matches `attempts` rows

### T302 — Streak & study-day hardening
- **Scope:** Integration tests for the nasty cases: month/year boundary, DST transition, missed day recovery, first-day-of-use.
- **Acceptance:**
  - [x] All edge tests green with mocked clock

### T303 — Analytics page
- **Scope:** Solved over time (stacked by difficulty), reviews/week, per-topic completion %, overdue backlog, difficulty split.
- **Acceptance:**
  - [x] Charts derive from `attempts` only; numbers reconcile with dashboard counts
  - As built: charts are hand-rolled SVG server components (no chart lib); no `GET /api/analytics/summary` route — the page is a server component over `lib/analytics.ts` pure builders

### T304 — Export / import JSON
- **Scope:** `GET /api/export` (progress + attempts + settings), import action with validation + preview; idempotent restore.
- **Acceptance:**
  - [x] Export → wipe → import reproduces identical state (round-trip test)
  - As built: import replaces all progress/attempts (idempotent); unknown slugs skipped with a count; DB round-trip test in `tests/backup-roundtrip.test.ts` (auto-skips without `DATABASE_URL`)

---

## Phase 4 — Extras (independently shippable)

### T401 — Reminders (Q5)
- **Scope:** Daily digest of due reviews + streak warning (email via Resend and/or PWA push). Decide channel per Q5.
- **Acceptance:**
  - [x] Reminder arrives at configured local time; includes due count + link
  - Q5 decided: email via Resend (free tier, no PWA push). Digest = due count, new suggestions, overdue warning, streak line, button to `/review`.
  - As built: `lib/reminder-email.ts` (pure builder) + `lib/reminders.ts` (send via Resend API + `reminder_log` table deduping to one send per study day); `pnpm remind [--force]` for local cron/systemd, `GET|POST /api/reminders/send [?force=1]` for deployed cron (`vercel.json` daily 16:00 UTC ≈ 18:00 Rome summer, 17:00 winter — adjust `schedule` for DST or a different hour); optional `CRON_SECRET` auth; env vars in `.env.example`. Verified with a real send (free-key restriction: recipient must be the Resend account email unless a domain is verified).

### T402 — Mobile responsive + tabs
- **Scope:** Breakpoint layout with tab nav (Dashboard / Problems / Reviews / Calendar); touch-friendly review session.
- **Acceptance:**
  - [x] Usable at 375px width; review flow completable on phone
  - As built: tabs use the 5 real routes (calendar lives on Dashboard); fixed bottom tab bar with icons shown below `md`; keyboard hints hidden on touch layouts; roadmap `minZoom` 0.25 so the graph fits small screens.
  - Bug found & fixed during verification: the review session re-read server-refreshed `items` while its index advanced, silently skipping one due problem per rating. Session now snapshots the queue at mount.

### T403 — Mock interview mode
- **Scope:** Random pick (still following roadmap order), visible timer, hints/solution disabled, post-session debrief.
- **Acceptance:**
  - [x] Session produces attempts with outcome rating as usual
  - As built: `/interview` picks randomly among the 5 nearest non-mastered problems in roadmap order; problem pinned in URL (`?p=slug`) so revalidations don't reroll it; `?x=slug` excludes it for "New problem"; count-up timer with 35:00 target (amber 35m, rose 45m), LeetCode/NeetCode links hidden until the attempt is finished and rated; elapsed time recorded in the attempt note (`mock 4:32`).

### T404 — Pattern mastery + random review
- **Scope:** Aggregate mastery score per `pattern_tags`; "random review" mode ignoring due dates.
- **Acceptance:**
  - [x] Scores update from attempts; random review can't corrupt schedule (still logs proper outcomes)
  - As built: mastery = per-tag average of problem strength (0 untouched/attempted, solved ramps with streak ÷3, mastered = 1), shown on Analytics with color-graded bars; random review = `/review?mode=random`, 8 random already-attempted problems, same `logAttempt` scheduling (verified: streak 0 + hints → +2d, matching the ladder).

### T405 — SM-2/FSRS scheduler behind flag
- **Scope:** Alternative scheduler implementation + settings toggle; migration/backfill plan for existing `next_review_date`s.
- **Acceptance:**
  - [x] Flag off = byte-identical v1 behavior; flag on = deterministic SM-2 with tests
  - As built: SM-2 (not FSRS) in `lib/sm2.ts`, chosen via Settings → Scheduler; quality map independent=5/hints=3/solution=2/fail=0, ease floor 1.3, mastered at interval ≥ 21d; `success_streak` keeps updating in SM-2 mode so switching back to the ladder is seamless.
  - Migration `0001_natural_shaman.sql` backfills SM-2 state from ladder data (interval = next review − last attempt, repetitions = min(streak, 3)); existing `next_review_date`s never change. Export/import carries `ease_factor`/`interval_days`/`repetitions` + the scheduler choice (older v1 backups import with defaults).

---

## Phase 5 — System design practice (branch `system-design`)

### T501 — Design track + first question
- **Scope:** Distinguish DSA vs system-design problems; seed one design question (URL shortener).
- **Acceptance:**
  - [x] Design problems live in the normal problems list under a `system-design` topic without breaking DSA invariants
  - As built: `problems.track` (`'dsa' | 'design'`, migration `0003_bored_thunderbolt.sql`); seed topic `system-design` + "Design a URL Shortener" with tags (api-design, storage, caching, estimation); LeetCode/NeetCode links render only when a URL exists; seed tests rescoped to the DSA track + a well-formed check for design problems.

### T502 — Excalidraw whiteboard with autosave
- **Scope:** In-page whiteboard on design problems; persist the scene server-side.
- **Acceptance:**
  - [x] Drawing survives reload with no explicit save action
  - As built: `@excalidraw/excalidraw` 0.18.1 via `next/dynamic` (`ssr: false`); `design_boards` table (`problem_id` PK FK cascade, `scene jsonb`, migration `0004_shallow_shape.sql`); `saveBoard` server action validates id/object/4MB and upserts; client debounces 1.5s on element changes, flushes on unmount, shows a save-status badge. Gotcha: dark theme inverts the canvas via CSS filter — do **not** set a dark `viewBackgroundColor` (double inversion renders a white board); the default inverts to `#121212`.
  - Not in v1: board is excluded from JSON export/backup and from `pnpm reset` (see T504).

### T503 — Guided practice session
- **Scope:** A way to actually work through a design question, not just draw.
- **Acceptance:**
  - [x] Timed phase flow + interviewer follow-ups + rubric self-review produce a rated attempt
  - As built: `lib/design.ts` (pure) = 5 phases 5/5/10/15/5 with prompts, 7-item rubric, `composeDesignNote`; `components/design-session.tsx` = start/pause timer, per-phase overrun highlighting, one-by-one follow-up reveal, rubric checkboxes, auto-composed note (`design 42:00 · phases 5/5 · rubric 5/7 · missed: …`) rated with the normal 4 outcomes. Verified e2e (draw → save → session → attempt row with composed note + correct ladder scheduling).

### T504 — Board lifecycle follow-ups
- **Scope:** Decide and implement board inclusion in export/import and reset.
- **Acceptance:**
  - [x] Export/import JSON either includes `design_boards` (size cap?) or documents the omission in the README
  - [x] `pnpm reset` behavior for boards decided (clear vs preserve)
  - Decision: include boards in the payload as an optional `designBoards` array (`problemSlug` + `scene` + `updatedAt`), validated with the same 4MB per-scene cap as autosave; import replaces boards only when the field is present, so pre-board backups leave current boards untouched. Reset preserves boards (it targets scheduling data). Both documented in the README "Backup & reset" section.
  - As built: `lib/backup.ts` (types + validation + `summarize` boards), `getExportPayload`/`applyImportPayload` (delete-and-restore inside the import transaction, unknown slugs skipped), preview/apply results + Settings UI show the board count, `pnpm reset` prints kept-boards count. Covered by unit tests (validation, size cap, summary) and DB roundtrip tests (restore from backup, legacy backup leaves boards alone).

### T505 — More system design questions
- **Scope:** Grow beyond the single seeded question (fundamentals + case studies); optionally filter problems by track.
- **Acceptance:**
  - [ ] ≥10 design questions seeded with follow-ups, in the order they should be practiced
  - [ ] Problems list can filter `track`

### T506 — Three-pane design workspace
- **Scope:** Turn the stacked design page into a focused practice workspace: framework/problem rail, Excalidraw board, scored rubric/probes/attempts rail.
- **Acceptance:**
  - [x] Dedicated `/problems/[slug]/design` route; overview page keeps progress/notes/history and links to it
  - [x] HelloInterview-aligned 7-phase framework (5/2/5/4/10/12/2) with per-phase timer, deliverables, and 0–4 scored rubric across four dimensions
  - [x] Structured review persists per attempt and the composed note stays editable
  - [x] Rails resize with localStorage; mobile switches between Problem/Framework/Board/Review tabs
- As built: `lib/design.ts` replaced the 5-phase/7-checkbox model with `DESIGN_PHASES` + four-category `DESIGN_RUBRIC`, `isDesignReview` validation, `composeDesignNote`, and `summarizeDesignReviews`; `components/design-workspace.tsx` + `design-framework-pane.tsx` + `design-review-pane.tsx` + `design-problem-pane.tsx` + `design-reference-gallery.tsx` (deleted `design-session.tsx`); `problems.description`/`reference_images` and `attempts.design_review` (migration `0013_heavy_kronos.sql`); `logAttempt` takes an optional validated `designReview`, JSON backup exports/imports it, and the design seed ships a prompt plus two reference SVGs (`public/design/`), locked until the first logged attempt. `SolveTimer` gained optional presets/default/label so design reuses it with 30/40/45m presets.

---

## Phase 6 — Journal (branch `journal`)

### T601 — Journal data model + tab
- **Scope:** Blog-like entries (date, optional title, ordered content blocks) under a new Journal tab.
- **Acceptance:**
  - [x] Entries persist and list under `/journal`, multiple per day allowed, date defaults to today
  - As built: `journal_entries` (`entry_date`, `title`, `blocks jsonb`, timestamps) + `journal_assets` (image bytes as `bytea` in Postgres so they survive a future Vercel/Neon deploy), migration `0005_tired_moira_mactaggert.sql`; `lib/journal.ts` block model (pure, unit tested); nav tab next to Dashboard; list grouped with Today/Yesterday labels and a preview line.

### T602 — Block editor
- **Scope:** Compose an entry from text, drawings, images and videos.
- **Acceptance:**
  - [x] Text (auto-growing), Drawing (own Excalidraw scene per block), Image (upload or clipboard paste, ≤5MB), Video (YouTube/Vimeo URL → embed) with reorder/remove; whole-entry autosave with status chip; reload restores everything
  - As built: `components/journal-editor.tsx` (debounced 1.5s autosave, flush on unmount), `app/api/assets/[id]` serves images with immutable caching, `parseEmbed` accepts youtube `watch?v=`/`youtu.be`/`shorts`/`embed` + vimeo, unsupported URLs fall back to a link card. Drawing reuses the shared `components/excalidraw-canvas.tsx` extracted from the design board (design board refactored onto it). Fix found in the process: Excalidraw emits a change on mount (empty or re-normalized elements) — the shared canvas now ignores changes until the user actually interacts, otherwise every reload autosaved an empty scene over the stored one (this also protected existing design boards retroactively).

### T603 — Activity draft
- **Scope:** Start an entry from what you actually did that day.
- **Acceptance:**
  - [x] "New entry + today's activity" and "Insert this day's activity" compose a text block from the day's attempts
  - As built: `getActivityDraftData` + `composeActivityDraft` produce `N problems: A (solved), B (with hints) and 2 more · 45 min logged · streak 4.`; empty days show "No attempts logged on this date yet."

### T604 — Markdown, code & problem blocks + read mode
- **Scope:** Make entries pleasant to read back: markdown rendering, syntax-highlighted code, linked problems, and a read/edit split.
- **Acceptance:**
  - [x] Text blocks render as GitHub-flavored markdown (headings, lists, bold, inline code, tables, links) in read mode
  - [x] Code block type with language picker; highlighted with highlight.js
  - [x] Python blocks are executable in the browser (Pyodide in a module worker, `▶ Run`, stdout/stderr/traceback, 12s kill for runaway loops)
  - [x] Problem block: search problems inline and embed a linked problem card (difficulty + status, live from `getProblemCards`)
  - [x] Entries with content open in read mode; Edit/Done toggles back and forth; autosave unchanged
  - As built: `components/journal-entry-view.tsx` owns entry state + autosave (editor is now controlled), `components/journal-reader.tsx` renders markdown via `react-markdown` + `remark-gfm` + `rehype-highlight`, `components/journal-blocks.tsx` shares embed/problem views between editor and reader, `searchProblemsForLink` action (top 8), `getProblemCards` hydrates linked problems server-side. E2E covers markdown headings/bold/inline code, hljs spans, problem card slug vs DB, read↔edit toggle and reload persistence.
  - As built (python runs): `public/pyodide-worker.js` (module worker — Pyodide ≥ v314 dropped classic workers; loads a pinned Pyodide from jsDelivr on first run) + `lib/python-runner.ts` (lazy singleton, one run at a time, terminate-on-timeout) + `components/python-run-panel.tsx` shown for `language === 'python'` blocks in both reader and editor. Verified end-to-end in headless Chrome: stdout capture, `ZeroDivisionError` traceback, `while True` killed at 12s, non-python blocks get no Run button, no page errors.

### T605 — Journal in backup & lifecycle
- **Scope:** Make journal data durable: export/import, reset policy, orphan cleanup.
- **Acceptance:**
  - [x] Entries (with image bytes embedded as base64) included in JSON export/backup
  - [x] `pnpm reset` decision: journal entries are preserved, like design boards
  - [x] Orphaned image assets cleaned up when a block/entry is deleted
  - As built: `ExportPayload.journalEntries` + `journalAssets` (optional fields, so older backups leave the journal untouched on import); `applyImportPayload` wipes+reinserts assets first and remaps `assetId` references in image blocks; `deleteOrphanJournalAssets` sweeps unreferenced assets on entry delete and when a save removes image blocks; validation cross-checks that every image block has its asset in the backup.

### T606 — Journal integrations (open, email link deferred)
- **Scope:** Journal touchpoints in the rest of the app.
- **Acceptance:**
  - [x] Dashboard quick-write box
  - [ ] Reminder email links to today's entry (deferred by user — reminders work is parked)
  - As built: `appendQuickJournalText` + `getJournalEntryByDate` in `lib/queries.ts` append a text block to the day's newest entry (creating the entry when missing); `quickWriteEntry` action revalidates `/`, `/journal` and the entry; `components/journal-quick-write.tsx` on the dashboard (⌘/Ctrl+Enter, success state with Open link, "Today's entry →" link once one exists). Tests: `journal-quick-write-db.test.ts` (create → append → newest-entry targeting). E2E `check-journal-quick-write.js`: dashboard create → link → append → editor shows both notes; DB restored afterwards.

### T607 — Journal calendar
- **Scope:** Browse and filter entries by date from the journal list page.
- **Acceptance:**
  - [x] Month grid on /journal with per-day entry markers; prev/next month + a "Today" reset button
  - [x] Clicking a day filters the list to that day; "Show all" clears the filter
  - [x] An empty past day offers New entry buttons (with/without that day's activity draft) dated that day
  - As built: pure helpers `monthKeyOf` / `shiftMonthKey` / `computeJournalMonth` in `lib/journal.ts`, client component `components/journal-browser.tsx` (calendar card sticky next to the entry cards on wide screens, future days disabled). Month switching is client-side over the already-fetched entry list — no extra queries. `NewEntryButton` gained a `compact` variant. E2E: `check-journal-calendar.js` covers select → create dated entry → day filter → show all → delete → back to empty; canonical journal e2e also asserts today's cell gets marked.

### T608 — Solve workspace (split screen)
- **Scope:** Read the statement and sketch the approach side by side while solving.
- **Acceptance:**
  - [x] `Solve` button on coding problems opens `/problems/<slug>/solve`
  - [x] Left pane: LeetCode statement fetched on first open (unofficial GraphQL), sanitized and cached in `problem_descriptions`; Refresh re-fetches; graceful fallback link when unreachable
  - [x] Statement styling matches LeetCode (inline code chips, boxed examples, bulleted constraints) and the Python 3 starter snippet is included under the statement
  - [x] Right pane: per-problem Excalidraw scratch board with the usual autosave (shares `design_boards` storage with system-design whiteboards)
  - [x] Draggable divider with remembered ratio, collapsible description, `Log attempt` (RatePanel) in-place, mobile Description/Board tabs
  - As built: `lib/leetcode.ts` (`titleSlugFromUrl`, `extractDescription`, `sanitizeDescriptionHtml` via `sanitize-html`, `groupExampleBlocks` for flat paragraph examples, `extractPython3Starter` from `codeSnippets`, `fetchLeetcodeDescription` with 15s abort), `ensureProblemDescription` action (returns cached html unless `force`, auto-refetches rows cached before `python3` existed), `problem_descriptions.python3` (migration `0008`, '' = no Python 3 snippet), `components/solve-workspace.tsx` (pointer-capture divider, ratio in `localStorage`, starter-code block with Copy), `.problem-description` scoped CSS in `globals.css` (LeetCode-like boxes for `example-block`/`example`, inline code chips, constraints). E2E `check-solve-workspace.js`: Solve link → description renders sanitized (no scripts/classes) → Refresh re-fetches → draw + autosave + DB scene → divider drag persists across reload → collapse/expand → log attempt updates attempts/progress → mobile tabs; DB state restored afterwards. E2E `check-solve-description.js`: example boxes keep a 2px left rule and Input/Output/Explanation, inline code chips have a background, constraints are bullets, Python 3 snippet labeled with Copy button; old-format `<pre>` examples keep wrapping; DB starter cached. Unit tests: `leetcode.test.ts` (heading order, boxed vs pre examples, class whitelist, snippet extraction).

### T609 — Attempt sketches (board snapshots per attempt)
- **Scope:** Keep the board as it looked for every logged attempt, not just the latest working board.
- **Acceptance:**
  - [x] Logging an attempt snapshots the current board into the attempt (`attempts.scene`, jsonb)
  - [x] Workspace logging uses the live canvas scene; logging elsewhere falls back to the saved board
  - [x] Empty boards store no snapshot; overlarge scenes rejected (same 4MB cap as boards)
  - [x] Attempt history shows a *Sketch* button that opens the frozen copy read-only in a modal
  - [x] *Clear board* in the workspace wipes the working scene without touching saved snapshots
  - As built: `sceneHasElements` in `lib/design.ts`; `snapshotBoardForAttempt` + `getAttemptScene` in `lib/queries.ts`; optional `scene` on `logAttempt`; `getScene` prop on `RatePanel`; `onSceneChange`/`clearSignal` on `DesignBoard` (clear saves an empty scene and remounts the canvas, pending autosave cancelled); `components/attempt-sketch.tsx` (lazy fetch, read-only `ExcalidrawCanvas`, Esc/backdrop close); migration `0007`. Tests: `design.test.ts` (sceneHasElements), `attempt-scene-db.test.ts` (snapshot/read-back/empty). E2E extended: attempt keeps a 1-element snapshot, history modal opens it, clear empties the working scene while the snapshot survives.

### T610 — Database backup & restore in Settings
- **Scope:** Whole-database dump/restore from the app, not just the JSON export.
- **Acceptance:**
  - [x] Settings → *Database backup*: create a dump, list recent ones, download a dump
  - [x] Restore from a listed dump after confirmation, atomically (invalid file leaves the DB untouched)
  - [x] Same dump format and retention as `pnpm backup` / `pnpm restore`
  - As built: `lib/db-backup.ts` (shared by the scripts, actions and download route: `pg_dump -Fc` via `docker exec`, newest `BACKUP_KEEP`=14 kept, filename pattern `leet_anki-YYYY-MM-DD-HHMMSS.dump`), `createDatabaseBackup` + `restoreDatabaseBackup` actions, `app/api/backup/[name]` download route, `components/db-backup.tsx` card in Settings. Unit tests: `db-backup.test.ts` (name validation, traversal rejection, listing). E2E: create → download → canary row → restore → canary gone, data intact.

---


### T611 — Python coding pane + debugger in the solve workspace
- **Scope:** A third, editable Python pane so solving happens in the app instead of LeetCode's editor.
- **Acceptance:**
  - [x] Third pane on desktop (board stays in the middle), Code tab on mobile, both dividers remembered, code pane hide/show
  - [x] Per-problem draft autosaved to `problem_code` and restored on reload; starts from the cached Python 3 starter
  - [x] A−/A+ controls scale the editor text independently of the rest of the UI; 100% resets and the size is remembered
  - [x] Run in the browser (Pyodide) with stdout/stderr, traceback and the crashing line highlighted
  - [x] Debug: gutter breakpoints, breakpoint/step pauses, Continue / Step over / Step in / Step out / Stop
  - [x] Output and a combined Debug panel (Variables + Call Stack) so both are visible at once; locals are read per selected frame; paused/error lines highlighted
  - [x] The Debug panel is resizable by dragging its top edge, with ArrowUp/ArrowDown support and double-click reset; the height is remembered
  - [x] Stack rows are clickable: selecting a frame jumps/scrolls the editor to its current line, moves the debug highlight, updates the status and shows that frame's locals in the Variables section
  - [x] Syntax errors reported with the traceback and offending line; infinite loops killed by the client timeout
  - [x] *Visualize* opens Python Tutor on the current code with an editable top-level call, refusing snippets over the embed limits
  - [x] A help popover next to *Debug*/*Visualize* explains what each tool is for, when to use it and the local/remote trade-offs
  - As built: `components/python-code-pane.tsx` (CodeMirror 6 with custom breakpoint gutter + line decorations, autosave with flush on unmount, mobile-friendly toolbar), `lib/python-debug.ts` (worker client, 90s load / 20s op limits, abort), `public/python-debug-worker.js` + `public/python-debug-driver.py` (replay-based debugger: each resume re-executes the script and skips visited stops, so no OS threads/SharedArrayBuffer are needed; output from replay is discarded), migration `0009` (`problem_code`), `saveProblemCodeDraft` action, `getProblemCode`/`saveProblemCode` queries. Tests: `python-debug-driver.test.ts` runs the Python self-test (breakpoints, step depth rules, loop hits, locals, tracebacks, syntax errors), `problem-code-db.test.ts` covers draft round-trip. E2E: `check-python-pane.js` (starter seeding → autosave → breakpoint → pause/variables → step → continue → finish/output → plain Run → reload persistence) and `check-python-pane-2.js` (read-only pause, step in/out + stack frames, error line/traceback, mobile Code tab/full width/no overflow). The CodeMirror instance is created only after its host has real dimensions (the mobile Code tab does not build an editor off-screen; desktop hide/show re-measures without losing the document), and the mobile code pane fills the workspace height so the editor and Output/Debug panels have room. Drafts are kept by `pnpm reset` and included in full DB dumps (not the JSON export). Python Tutor support: `lib/python-tutor.ts` builds the `iframe-embed.html#code=…&mode=display&py=311&curInstr=0` deep link, appends a suggested `print(Solution().method(...))` call parsed from the selected `class Solution` method (or a top-level function) unless the code already has a top-level call to it, and enforces the 2,000-char source / 5,600-char URL limits; `components/python-tutor-dialog.tsx` shows the iframe with a *Run call* editor, *Update*, *Open in new tab*, loading and privacy notes; `components/python-code-pane.tsx` adds the *Visualize* button, frame selection (selecting a Stack row dispatches a debug-line decoration plus `EditorView.scrollIntoView` and updates the combined Debug locals from that frame), a resizable bottom panel with a drag handle, keyboard resizing, double-click reset and localStorage persistence, and scoped A−/A+ editor text-size controls (`--editor-font-size` on the pane, 80–180%, persisted), and `components/debug-visualize-help.tsx` adds the accessible hover/focus/click help popover that compares Debug with Visualize. `tests/python-tutor.test.ts` covers invocation shapes (multiline/defaulted/dropped params), URL encoding and over-limit errors; headless Chrome checks the embed, Update/close/Escape, the rendered frame, and mobile fit. Because Python Tutor runs remotely, the README no longer claims the Python pane never leaves the browser — only that code is never sent to LeetCode.

### T612 — Solve timer
- **Scope:** Time-boxed solving with a visible countdown and a hint/solution prompt when time runs out.
- **Acceptance:**
  - [x] Header timer with 15 / 20 / 30-minute presets, Start and Stop; countdown survives a reload
  - [x] At zero: prompt to check hints/solution or keep going; Keep going switches to an overtime clock
  - [x] The prompt sits above the mobile tab bar and does not overflow narrow screens
  - [x] Logging from the workspace records `attempts.duration_seconds`; capped at the limit unless Keep going was used
  - As built: `lib/solve-timer.ts` (storage key + parse/countdown/elapsed helpers, 24h cap), `components/solve-timer.tsx` (localStorage-backed via `useSyncExternalStore`, per-problem key, 1s tick, visibility catch-up, expiry toast), `logAttempt` accepts/validates/inserts `durationSeconds`, `RatePanel` gets optional `getDurationSeconds`/`onLogged`. Tests: `tests/solve-timer.test.ts`. E2E covers preset start/countdown/persistence, expiry prompt, Keep going/Stop, mobile placement and the logged duration (with the test attempt cleaned up).

### T613 — Attempt solution snapshots + time in history
- **Scope:** Keep the code and time for every logged attempt, not just the live draft and the board sketch.
- **Acceptance:**
  - [x] Logging from the solve workspace stores the current editor code on the attempt (`attempts.code`) alongside `attempts.duration_seconds`
  - [x] Attempt history shows the time spent for attempts logged with a timer
  - [x] Attempt history gets a *Code* button that opens the frozen solution read-only, next to *Sketch*
  - [x] Empty code is stored as null; over-long code is rejected; the editor is snapshotted via an imperative `getCode()` handle (works before edits and after typing)
  - As built: migration `0010` adds `attempts.code`; `logAttempt` validates `code` against `MAX_PROBLEM_CODE_CHARS` and inserts it; `PythonCodePane` exposes `getCode()`, `SolveWorkspace` passes it through `RatePanel`; `getAttemptCode` + `fetchAttemptCode` load a snapshot lazily; `AttemptCode` modal mirrors the sketch viewer (copy button included); `getProblemDetail` returns `hasCode`/`durationSeconds`; the history row renders `formatDurationLabel` plus *Code*/*Sketch* buttons. JSON export/import now carries `attempts[].code` and `attempts[].scene` (optional for older backups) so the backup round-trip no longer drops attempt snapshots. Tests: `formatDurationLabel` cases in `tests/solve-timer.test.ts` and `tests/attempt-code-db.test.ts`. E2E logs an attempt with a preselected timer and edited code, then checks the duration and code modal on the problem page (on a clean problem, with the attempt/progress/description rows removed afterwards).

### T614 — Attempt audio narration
- **Superseded by T615:** the audio-only build shipped first, then was replaced by screen + mic video; legacy audio playback/export remains.
- **Scope:** Record a spoken explanation while solving and keep it with the logged attempt.
- **Acceptance:**
  - [x] *Record* / *Stop* in the solve workspace header with elapsed time; preview or discard before logging
  - [x] Audio uploads when the attempt is logged and attaches atomically to that attempt; upload failure blocks logging with a retry
  - [x] Attempt history gets an *Audio* button with playback and download; Range requests work for seeking
  - [x] JSON export/import carries the narration, and the destructive backup round-trip preserves it byte-for-byte
  - [x] Limits and lifecycle: one recording per attempt, 60MB / 2h cap, supported browser audio MIME types, unattached drafts deleted on discard and swept after 7 days
  - As built: migration `0011` adds `attempt_recordings` (`problem_id` FK cascade, nullable unique `attempt_id`, `mime_type`, `duration_seconds`, `bytea bytes`); `lib/audio.ts` holds MIME/limit helpers; `POST /api/recordings` accepts the raw blob with `X-Problem-Id`/`X-Recording-Duration`, `GET|HEAD|DELETE /api/recordings/[id]` serves bytes with ranges/download and deletes only unattached drafts; `AudioRecorder` exposes `getRecordingId()`/`clearAfterLog()`; `logAttempt({ recordingId })` validates and attaches inside its transaction; history joins the recording id and renders `AttemptAudio`. Export embeds base64 `attempts[].audio` (optional, so older backups import unchanged); import re-inserts recordings after attempts. `pnpm reset` now clears recordings and drafts explicitly. Tests: `audio.test.ts`, `attempt-audio-db.test.ts`, backup validation + audio round-trip. Fake-mic E2E records ~2s, logs, verifies playback/range/download/history modal and mobile no-overflow; desktop screenshots reviewed. Also fixed the duplicate-key warning caused by the timer and recorder sharing `key={problemId}` in the workspace header.

### T615 — Screen + mic video replay
- **Scope:** Replace audio narration with a synchronized video replay of the solving session.
- **Acceptance:**
  - [x] *Record* captures the chosen tab/window plus microphone and produces a single video with synchronized audio
  - [x] *Stop*, preview and discard before logging; stopping browser screen sharing ends the recording cleanly
  - [x] Video uploads when the attempt is logged and attaches atomically; upload failure blocks logging with a retry
  - [x] Attempt history gets a *Replay* button with video playback, Range seeking and download
  - [x] Starting a recording starts the solve timer if it is idle, so the logged attempt carries its elapsed time
  - [x] Video files live outside Postgres; the DB stores only `file_name` / `byte_size` metadata
  - [x] Existing pre-video audio recordings remain playable and JSON-exportable
  - [x] Reset/import remove orphaned video files; unattached drafts are swept after 7 days
  - As built: migration `0012` makes `attempt_recordings.bytes` nullable and adds unique `file_name` / `byte_size`; `lib/recording.ts` holds MIME/limit/extension helpers; `lib/recording-storage.ts` streams uploads to `ATTEMPT_RECORDING_DIR` (default `media/attempt-recordings`), writes temp files atomically, validates UUID names, caps video at 500MB / 2h and deletes files; `POST /api/recordings` uses the Node runtime and raw stream; `GET|HEAD|DELETE /api/recordings/[id]` serves files or legacy inline bytes with ranges/downloads; `VideoRecorder` combines `getDisplayMedia` video with `getUserMedia` mic audio, stops when screen sharing ends and starts the idle solve timer so logged attempts carry elapsed time; history renders `AttemptReplay` as video or legacy audio and falls back to the recording length when no timer duration was stored. JSON export keeps legacy `attempts[].audio` but excludes video bytes; import clears local video files. Full DB dumps must be paired with the recording directory. Tests: `recording.test.ts`, `recording-storage.test.ts`, `attempt-recording-db.test.ts` (including legacy audio + video metadata/export exclusion), and the existing backup suite.
  - Audio fixes: `VideoRecorder` patches the recorded WebM with `fix-webm-duration` (skipped above 150MB) so Chrome no longer reports `duration = Infinity` and the replay is seekable; the mic is routed through a Web Audio graph that downmixes to mono, applies a 120 Hz high-pass plus an 80 Hz peaking notch (room/keyboard rumble suppression) and duplicates to identical stereo L/R, falling back to the raw track when `AudioContext` cannot start. E2E asserts finite duration, a seekable range, working `currentTime` seeks and 2-channel audio with matching levels.

### T616 — Load previous attempts into the workspace
- **Scope:** Pull saved attempt snapshots back into the working code draft and working board without opening the read-only history modals.
- **Acceptance:**
  - [x] Code header *Load* menu lists *Starter code* plus attempts with saved code; opens on hover or click
  - [x] Selecting an attempt replaces the editor draft, clears debug/output state, and re-saves the draft; disabled while running or paused
  - [x] Board header *History* menu lists attempts with saved sketches; selecting one asks before replacing the working sketch, then saves the restored board
  - [x] Menus handle empty/loading/error states, Escape/outside-click close, touch, and mobile widths without overflow
  - [x] Hovering or focusing an attempt shows a read-only preview of the saved code/sketch before loading; the preview has its own *Load* action and never mutates the workspace
  - [x] Previews stay within the viewport, sit beside the menu, shrink to fit tablet widths, and stay hidden on touch-sized screens
  - [x] No new query or migration: uses `getProblemDetail().history` (`hasCode`/`hasScene`) and the existing `fetchAttemptCode` / `fetchAttemptScene` actions
  - As built: `lib/attempts.ts` defines the serializable `AttemptSnapshotSummary`; `components/attempt-history-menu.tsx` is the shared hover/click menu plus a portaled side preview (line-numbered code, fitted read-only Excalidraw sketch, cached fetches, preview Load); `app/problems/[slug]/solve/page.tsx` maps history into summaries; `SolveWorkspace` wires the code and board menus; `PythonCodePane` loads a snapshot through CodeMirror and `saveProblemCodeDraft`; `DesignBoard` now exposes a `loadScene()` imperative handle and remounts `ExcalidrawCanvas` with the selected elements. E2E `check-attempt-history.js` covers desktop/mobile menu fit, hover/click, Escape and attempt listing; `check-attempt-preview.js` covers code/sketch previews, viewport fit and no-load-on-hover; `check-attempt-preview-load.js` loads both snapshots from the preview; `check-attempt-load.js` loads both snapshots and verifies the draft/board rows, restoring the original DB rows afterwards.

### T617 — Interview framework in the solve workspace
- **Scope:** Keep the Tech Interview Handbook's full during-interview checklist one click away without taking space from the scratch board.
- **Acceptance:**
  - [x] *Framework* button sits beside the timer and shows the current step (`1/6` … `6/6`)
  - [x] Every word of the article's six during-interview steps is rendered verbatim, including every check, explanatory note, input-clarification example, avoid item, and inline link
  - [x] Article links keep their original destinations and open in a new tab
  - [x] Scrollable dialog with a desktop step sidebar and a compact numbered stepper on tablet/mobile
  - [x] *Back* / *Next* plus direct step navigation; the last step offers *Restart*
  - [x] Step survives closing/reopening; Escape, the close button, and backdrop click close it; focus stays trapped and returns to the trigger
  - [x] No board space is consumed: the canvas fills the pane and the trigger aligns vertically with the timer
  - [x] No horizontal overflow at 390 / 768 / 1024 / 1440px
  - As built: `lib/interview-framework.ts` stores the six article bodies verbatim, including nested lists, block-quote notes, and original link targets; `components/interview-framework.tsx` renders them through the header trigger and portaled dialog; `SolveWorkspace` places the trigger before `SolveTimer`, and `DesignBoard` uses `min-h-0 flex-1`. E2E `check-interview-framework.js` covers alignment with the timer, scrolling, navigation, focus return, and responsive dialog fit; `check-interview-framework-content.js` compares every step's rendered text and links against the live article. Screenshots at desktop, 1024, tablet, and mobile widths.

### T618 — Rich-text journal text blocks
- **Scope:** Replace the plain Markdown textarea in journal entries with a WYSIWYG editor without changing the stored block model or the read view.
- **Acceptance:**
  - [x] Text blocks edit through Tiptap with a compact toolbar (bold, italic, strikethrough, heading, bulleted/numbered list, quote, inline code, link, clear)
  - [x] Content is stored as Markdown in the existing `text` block, so the reader and entry previews keep working
  - [x] Existing Markdown entries load in the editor, including headings, links, tables, task lists, images and fenced code
  - [x] Toolbar state reflects the current selection; link edits use a URL prompt and support removing a link
  - [x] Autosave still debounces at 1.5s and the editor works at 390px without horizontal overflow
  - As built: `components/journal-rich-text.tsx` wraps `@tiptap/react` with StarterKit, Placeholder, Image, TableKit, TaskList/TaskItem and `tiptap-markdown` (`html: false`, Markdown source of truth); `.journal-prose` styles in `globals.css` mirror the reader typography; `journal-editor.tsx` renders it in place of `AutoTextarea`. E2E checked bold/list round-trip through the DB and reader, link edits, existing Markdown parsing (h1–h6, inline images, tables, task lists, fences), and mobile fit.
  - Note: table column alignment, raw HTML, footnotes and definition lists normalize on edit; text, headings h1–h6, lists, quotes, code, links, images, task lists and table structure are preserved.

### T619 — Read-mode journal block focus toolbar
- **Scope:** Make individual journal blocks actionable in the read view without leaving it or scanning the whole entry.
- **Acceptance:**
  - [x] Single click selects a block with an accent ring and a floating toolbar (move up/down, edit, delete, more)
  - [x] First click on links/buttons/interactive blocks selects; once selected, links and buttons work normally
  - [x] Double-click (or the pencil) opens edit mode focused on that block; text blocks focus Tiptap and code blocks focus the textarea, other block types scroll into view
  - [x] More menu duplicates a block after its source and moves it to top/bottom; all actions autosave at 1.5s
  - [x] Delete clears selection; Escape and outside clicks clear selection; toolbar hides when the block is removed
  - [x] Video embeds shield the iframe until selected; toolbar and ring fit 390px without horizontal overflow
  - As built: `components/journal-block-toolbar.tsx` draws inline SVG actions/menu; `components/journal-reader.tsx` owns selection, first-click suppression and the accent ring; `components/journal-entry-view.tsx` adds `focusBlockId`, `duplicateBlock` and `moveBlockTo`; `components/journal-editor.tsx` scrolls to and focuses the block, and `journal-rich-text.tsx` accepts `autoFocus`. E2E `journal-block-toolbar-look.js`, `journal-block-focus.js`, `journal-block-toolbar-e2e.js` and `journal-block-link.js` cover selection, focus, linked blocks, reorder, duplicate, delete, Escape/outside click and the 390px layout.
  - Note: linked problem cards and video iframes use their normal click behavior; use the pencil to edit those blocks.

### T620 — Journal hover insertion controls
- **Scope:** Add centered text/code insertion controls above and below read-mode blocks.
- **Acceptance:**
  - [x] Hover, keyboard focus or block selection reveals + Code / + Text pills at both edges with horizontal guide lines
  - [x] Top controls insert before the block; bottom controls insert after it using the existing text/code constructors and editors
  - [x] Insertion opens edit mode with the new block focused and preserves the existing autosave flow
  - [x] Touch selection exposes the controls; at 390px the toolbar and insertion buttons do not overlap or overflow
  - As built: `components/journal-block-insert.tsx` renders the shared edge controls; `JournalReader` places them around each block and excludes their clicks from first-click suppression; `JournalEntryView` splices in the new block and reuses edit focus. Browser verification covered all four type/position combinations, editor focus, persisted ordering, hidden/hover visibility and mobile fit.

## Blocked on decisions

| Ticket | Question | Default assumed by this list |
| --- | --- | --- |
| T101 | Q1 single-user + passcode | Yes, passcode gate |
| T102 | Q4 study-day boundary | Midnight |
| T103 | Q3 fail behavior | Full streak reset |
| T108 | Q6 pace | 2 new/day, cap 20 reviews/day |
| T111 | Q2 deploy timing | Deploy at end of Phase 1 |

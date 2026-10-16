# LeetAnki — Ticket List

Derived from [PLAN.md](./PLAN.md) · Created 2026-10-16
Legend: **Size** S ≤ 2h · M ≤ 1d · L > 1d — **Status** `open` / `in progress` / `done`
Open questions (Q1–Q6) refer to PLAN.md §15.

## Summary

| ID | Phase | Title | Depends on | Size | Status |
| --- | --- | --- | --- | --- | --- |
| T001 | 0 | Project scaffold (Next.js + TS + Tailwind + shadcn) | — | M | open |
| T002 | 0 | Database setup (Drizzle + Postgres + schema) | T001 | S | open |
| T003 | 0 | Author `seed/problems.json` (150 problems) | T002 | L | open |
| T004 | 0 | Author `seed/roadmap.json` (positions + edges) | T002 | S | open |
| T005 | 0 | Idempotent seed script | T003, T004 | S | open |
| T006 | 0 | Vitest + seed integrity test + CI | T001, T005 | S | open |
| T101 | 1 | Passcode gate middleware (Q1) | T001 | S | open |
| T102 | 1 | `lib/dates.ts` study-day helpers + tests (Q4) | T001 | S | open |
| T103 | 1 | `lib/scheduler.ts` pure engine + exhaustive tests (Q3) | T002, T102 | M | open |
| T104 | 1 | `lib/streaks.ts` + tests | T102 | S | open |
| T105 | 1 | Problems list page (table, filters, search) | T002, T005 | M | open |
| T106 | 1 | Problem detail page (rate panel, notes, history) | T107 | M | open |
| T107 | 1 | Server actions: `logAttempt`, `updateNotes`, `updateSettings` | T103 | S | open |
| T108 | 1 | Today queue API + recommendation logic (Q6) | T103 | M | open |
| T109 | 1 | Review session page (queue flow, shortcuts, summary) | T106, T108 | M | open |
| T110 | 1 | Basic dashboard (ProgressCard, TodayQueue, streaks) | T107, T108 | M | open |
| T111 | 1 | Deploy to Vercel + Neon (Q2) | T101, T110 | S | open |
| T201 | 2 | Roadmap graph component (React Flow, static layout) | T004, T005 | M | open |
| T202 | 2 | Roadmap node states wired to DB | T201, T110 | S | open |
| T203 | 2 | Topic side panel + "filter problems" action | T202, T105 | S | open |
| T204 | 2 | Calendar widget (month grid, day states) | T104, T110 | M | open |
| T205 | 2 | StreakPanel + countdown-to-midnight widget | T104 | S | open |
| T206 | 2 | Dashboard layout finalization (match screenshot ≥1280px) | T201–T205 | M | open |
| T301 | 3 | Interactive month calendar (navigation, data wiring) | T204 | M | open |
| T302 | 3 | Streak & study-day hardening (edge-case tests) | T104, T301 | S | open |
| T303 | 3 | Analytics page (5 charts from `attempts`) | T110 | M | open |
| T304 | 3 | Export / import JSON round-trip | T103 | S | open |
| T401 | 4 | Reminders (email via Resend and/or PWA push) (Q5) | T111 | M | open |
| T402 | 4 | Mobile responsive + tab navigation | T206 | S | open |
| T403 | 4 | Mock interview mode (random, timer, no hints) | T109 | M | open |
| T404 | 4 | Pattern mastery scores + random review mode | T303 | S | open |
| T405 | 4 | SM-2/FSRS scheduler behind feature flag | T103, T304 | L | open |

**Critical path:** T001 → T002 → T003 → T005 → T102 → T103 → T107 → T110 → T206.
**Phase 1 exit criterion:** app is usable daily even if everything in Phases 2–4 is skipped.

---

## Phase 0 — Scaffold & seed

### T001 — Project scaffold
- **Scope:** `create-next-app` (Next.js 15, App Router, TS); Tailwind v4; shadcn/ui init; dark theme default; lint + typecheck scripts; base layout shell.
- **Acceptance:**
  - [ ] `pnpm dev` boots a styled page; `pnpm lint` and `pnpm typecheck` pass
  - [ ] Dark theme applied by default

### T002 — Database setup
- **Scope:** Drizzle + local Postgres (Docker compose); write `lib/db/schema.ts` for `topics`, `problems`, `progress`, `attempts`, `settings` (PLAN.md §4); generate + apply migration; seed single settings row.
- **Acceptance:**
  - [ ] Migration applies cleanly on fresh DB; indexes present (`progress.next_review_date`, `attempts.study_date`)
  - [ ] Settings row `id=1` exists after seed

### T003 — Author `seed/problems.json` (150 problems)
- **Scope:** All 150 entries: `slug, title, difficulty, topic, order, leetcodeUrl, videoUrl?, isPremium, patternTags[]`, sourced from the public NeetCode 150 list. Split by topic if it helps review.
- **Acceptance:**
  - [ ] 150 rows; difficulty split 28/101/21; per-topic counts match PLAN.md §10 table
  - [ ] Every row has a unique slug and a LeetCode URL; premium problems flagged

### T004 — Author `seed/roadmap.json`
- **Scope:** Node positions matching the screenshot layout + edge list; verify edges against neetcode.io/roadmap (PLAN.md §8 draft).
- **Acceptance:**
  - [ ] All 18 topics present with x/y; no orphan topics without an edge path from Arrays & Hashing (except verified roots)
  - [ ] Edges reviewed against live NeetCode roadmap

### T005 — Idempotent seed script
- **Scope:** `seed/seed.ts` upserts by slug; safe to re-run; loads topics → problems → settings.
- **Acceptance:**
  - [ ] Running twice produces no duplicates; updates reflect edits to JSON

### T006 — Vitest + seed integrity test + CI
- **Scope:** Vitest setup; seed integrity test (counts, enums, unique slugs, URL presence); GitHub Actions workflow: lint + typecheck + tests.
- **Acceptance:**
  - [ ] `pnpm test` fails if any count/slug/URL check breaks
  - [ ] CI runs on push and is green

---

## Phase 1 — Core loop MVP

### T101 — Passcode gate middleware (Q1)
- **Scope:** `middleware.ts` checking signed cookie against `APP_PASSCODE`; minimal login page; everything behind gate.
- **Acceptance:**
  - [ ] Unauthenticated requests redirect to login; correct passcode grants access; wrong passcode rejected

### T102 — `lib/dates.ts` study-day helpers + tests (Q4)
- **Scope:** `todayInTz(timezone)`, `addDays`, `isDue`, `isOverdue`, formatting helpers; all date math goes through this module (DATE-only semantics).
- **Acceptance:**
  - [ ] Unit tests cover timezone conversion and month boundaries
  - [ ] No raw `new Date()` date-comparisons elsewhere in codebase (grep check)

### T103 — `lib/scheduler.ts` pure engine + exhaustive tests (Q3)
- **Scope:** Pure `schedule()` per PLAN.md §5.6 contract: ladder lookup, streak update, status derivation. Fail behavior per Q3 decision.
- **Acceptance:**
  - [ ] Table-driven tests: all 4 outcomes × streak 0–5; first attempt; overdue reschedule; same-day re-attempt; fail reset
  - [ ] Zero I/O in module; verified by import inspection

### T104 — `lib/streaks.ts` + tests
- **Scope:** Current/best streak from `attempts.study_date` (DISTINCT dates); today-empty rule (PLAN.md §6).
- **Acceptance:**
  - [ ] Tests: gap breaks streak, today-empty does not, best streak across month boundary

### T105 — Problems list page
- **Scope:** Table (title, topic, difficulty, status, next review, streak); filters: topic, difficulty, status, due today, overdue, mastered; search by title + pattern tags.
- **Acceptance:**
  - [ ] All 150 visible; each filter composes with search; due/overdue filters agree with `next_review_date`

### T106 — Problem detail page
- **Scope:** Header (title, difficulty, topic, LeetCode + video links, premium badge); rate-attempt panel (4 outcomes + optional note/duration); schedule card; notes editor (insight, mistake, pattern tags, freeform); attempt history timeline.
- **Acceptance:**
  - [ ] Rating an outcome updates schedule card and history without reload
  - [ ] Notes persist and are searchable from T105

### T107 — Server actions: `logAttempt`, `updateNotes`, `updateSettings`
- **Scope:** Actions wrap scheduler + DB writes transactionally (attempt insert + progress update atomically). Single-writer invariant.
- **Acceptance:**
  - [ ] Attempt row and progress row always consistent (transaction test)
  - [ ] Revalidation refreshes queue/dashboard

### T108 — Today queue API + recommendations (Q6)
- **Scope:** `GET /api/queue/today`: due reviews (`next_review_date <= today`, cap per settings) + new recommendations (roadmap order, `daily_new_target`).
- **Acceptance:**
  - [ ] Caps respected; ordering correct; no solved problem recommended as "new"

### T109 — Review session page
- **Scope:** One-card-at-a-time queue, progress counter, per-problem rate → next, keyboard shortcuts 1–4, end summary (reviewed N, next-due spread).
- **Acceptance:**
  - [ ] Completing the queue reschedules every problem; summary numbers match attempts logged
  - [ ] Keyboard-only flow possible

### T110 — Basic dashboard
- **Scope:** ProgressCard (E/M/H solved, total + completion ring, topic dropdown placeholder) + TodayQueue + streak counts. Simple layout, screenshot fidelity deferred to T206.
- **Acceptance:**
  - [ ] Counts match DB; "Start review session" leads to T109

### T111 — Deploy to Vercel + Neon (Q2)
- **Scope:** Provision Neon, run migrations + seed against it, deploy, set env vars (`APP_PASSCODE`, `DATABASE_URL`, timezone).
- **Acceptance:**
  - [ ] Production URL loads behind passcode; logging an attempt persists across deploys

---

## Phase 2 — Roadmap graph + dashboard finalization

### T201 — Roadmap graph component
- **Scope:** `@xyflow/react` canvas; custom TopicNode (title bar, progress underline); static positions from `roadmap.json`; draggable-disabled, zoom/pan.
- **Acceptance:**
  - [ ] All 18 nodes + edges render matching the screenshot layout

### T202 — Node states wired to DB
- **Scope:** grey/blue/green + orange overdue badge per PLAN.md §8; live from topic rollups.
- **Acceptance:**
  - [ ] Changing a problem's status recolors its node without redeploy

### T203 — Topic side panel
- **Scope:** Click node → stats (solved/total, due count, next recommended) + "filter problems" deep-link into T105.
- **Acceptance:**
  - [ ] Panel numbers match filtered problems list exactly

### T204 — Calendar widget (dashboard)
- **Scope:** Month grid with day states per PLAN.md §7.4 (today, studied, due-not-cleared, future, missed, selected).
- **Acceptance:**
  - [ ] States match attempt data on seeded history; red dashed ring appears only for days with uncleared dues

### T205 — StreakPanel + countdown widget
- **Scope:** Current/best streak tiles; live countdown to local midnight ("14:21:26 left" per screenshot).
- **Acceptance:**
  - [ ] Countdown ticks every second and resets at midnight in configured TZ

### T206 — Dashboard layout finalization
- **Scope:** Left ~65% roadmap / right widget column; top bar; spacing, typography, colors to match the screenshot reference at ≥1280px.
- **Acceptance:**
  - [ ] Side-by-side comparison with screenshot passes (layout, not pixel-perfect); no horizontal overflow

---

## Phase 3 — Calendar, streaks, analytics, backup

### T301 — Interactive month calendar
- **Scope:** Month navigation, day drill-down (click day → attempts/due list), full data wiring for all states.
- **Acceptance:**
  - [ ] Navigate across 12 months without errors; day detail matches `attempts` rows

### T302 — Streak & study-day hardening
- **Scope:** Integration tests for the nasty cases: month/year boundary, DST transition, missed day recovery, first-day-of-use.
- **Acceptance:**
  - [ ] All edge tests green with mocked clock

### T303 — Analytics page
- **Scope:** Solved over time (stacked by difficulty), reviews/week, per-topic completion %, overdue backlog, difficulty split.
- **Acceptance:**
  - [ ] Charts derive from `attempts` only; numbers reconcile with dashboard counts

### T304 — Export / import JSON
- **Scope:** `GET /api/export` (progress + attempts + settings), import action with validation + preview; idempotent restore.
- **Acceptance:**
  - [ ] Export → wipe → import reproduces identical state (round-trip test)

---

## Phase 4 — Extras (independently shippable)

### T401 — Reminders (Q5)
- **Scope:** Daily digest of due reviews + streak warning (email via Resend and/or PWA push). Decide channel per Q5.
- **Acceptance:**
  - [ ] Reminder arrives at configured local time; includes due count + link

### T402 — Mobile responsive + tabs
- **Scope:** Breakpoint layout with tab nav (Dashboard / Problems / Reviews / Calendar); touch-friendly review session.
- **Acceptance:**
  - [ ] Usable at 375px width; review flow completable on phone

### T403 — Mock interview mode
- **Scope:** Random pick (still following roadmap order), visible timer, hints/solution disabled, post-session debrief.
- **Acceptance:**
  - [ ] Session produces attempts with outcome rating as usual

### T404 — Pattern mastery + random review
- **Scope:** Aggregate mastery score per `pattern_tags`; "random review" mode ignoring due dates.
- **Acceptance:**
  - [ ] Scores update from attempts; random review can't corrupt schedule (still logs proper outcomes)

### T405 — SM-2/FSRS scheduler behind flag
- **Scope:** Alternative scheduler implementation + settings toggle; migration/backfill plan for existing `next_review_date`s.
- **Acceptance:**
  - [ ] Flag off = byte-identical v1 behavior; flag on = deterministic SM-2 with tests

---

## Blocked on decisions

| Ticket | Question | Default assumed by this list |
| --- | --- | --- |
| T101 | Q1 single-user + passcode | Yes, passcode gate |
| T102 | Q4 study-day boundary | Midnight |
| T103 | Q3 fail behavior | Full streak reset |
| T108 | Q6 pace | 2 new/day, cap 20 reviews/day |
| T111 | Q2 deploy timing | Deploy at end of Phase 1 |
| T401 | Q5 reminder channel | None in v1 (P4 item) |

# LeetAnki — NeetCode 150 Spaced-Repetition Tracker

**One-liner:** A single-user app that answers one question every day — *"What should I solve and review today for NeetCode 150?"* — via spaced-repetition scheduling, a roadmap graph, calendar streaks, and analytics.

**Plan status:** v1 · 2026-10-16
**Source plan reviewed:** `~/Downloads/neetcode_150_app_plan.md`

---

## 1. Review of the source plan

**Verdict: the vision and screenshot layout are right; the spec has holes.** Keep the core loop, the dashboard layout (graph left / widgets right), rule-based scheduling first, and the Next.js + Postgres stack. Below is what changes and what was missing.

### 1.1 Changes (decisions taken in this plan)

| # | Source plan said | This plan | Why |
| --- | --- | --- | --- |
| 1 | Multi-user: `user_id` on every table, auth in Phase 1 | Single user; no `users` table; passcode-gate middleware if deployed publicly | Personal app. Removes auth UI, sessions, tenancy. Migration path: add `users` + `user_id` default later |
| 2 | Single `review_stage` but four per-outcome ladders | One `success_streak` counter; interval = `lookup(outcome, streak)` | Removes ambiguity when outcomes alternate (hints → independent → fail …) |
| 3 | `next_review_at` timestamp | `next_review_date` (DATE) + timezone setting | "Due today" becomes a pure date comparison; eliminates timezone/DST edge bugs |
| 4 | `study_sessions` table | Derive activity from `attempts.study_date` (DISTINCT dates) | No denormalized counters to drift out of sync; add table later only if duration analytics need it |
| 5 | `used_hints` + `viewed_solution` booleans + `outcome` | `outcome` enum only | Booleans are redundant with outcome and will drift |
| 6 | One free-text `notes` field | Structured `key_insight` / `common_mistake` + `pattern_tags[]` + `notes` | Enables the "search by pattern" feature the source plan itself lists |
| 7 | Option B: Django REST backend | Next.js full-stack only | One app to build and deploy for a personal tool |
| 8 | "Create seed data" (no source given) | `seed/problems.json` + integrity test (150 rows; 28/101/21; per-topic counts) | The data is the foundation; verify it at build time |
| 9 | No test strategy | Vitest: table-driven tests for the scheduler + seed integrity | The scheduler is the product's core; it must be provably correct |
| 10 | `ease_rating` column | Dropped in v1 (reserved for SM-2/FSRS upgrade) | Avoid unused complexity |
| 11 | Import/export in Phase 4 | Moved to Phase 3 | Losing weeks of progress is unacceptable for a tracker |

### 1.2 Gaps in the source plan (specified in this plan)

- Study day & timezone rules (§6)
- Streak definition and edge cases (§6)
- Calendar day states and their exact meanings (§7.4)
- Countdown-to-midnight widget (visible in the screenshot) — was unaddressed (§7.1)
- New-problem recommendation algorithm (§5.4)
- Same-day re-attempts and idempotency rules (§5.5)
- Explicit non-goal: **no LeetCode scraping / auto-verification** — all tracking is manual rating

---

## 2. Product definition

### 2.1 Core loop

```mermaid
flowchart LR
    A[Open app] --> B["Today queue:<br/>due reviews + new problems"]
    B --> C[Solve / review on LeetCode]
    C --> D["Rate outcome:<br/>independent / hints / solution / fail"]
    D --> E[Scheduler sets next review date]
    E --> F[Progress, roadmap, calendar, streak update]
    F --> A
```

### 2.2 Scope

- **In scope (P0–P3):** the loop above; problems list/detail; scheduling engine; roadmap graph; calendar + streaks; analytics; import/export; passcode gate.
- **Non-goals:** multi-user, social features, AI hints, code execution/sandbox, LeetCode integration or scraping, native mobile app.
- **Target user:** one person preparing for interviews; one timezone; manual verification of solves.

---

## 3. Key decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Auth | None; passcode gate (`APP_PASSCODE` env + signed cookie in middleware) | Personal app; keeps deploy safe without an auth system |
| Framework | Next.js 15 (App Router) + TypeScript | Source plan's choice; server actions simplify mutations |
| Styling | Tailwind v4 + shadcn/ui, **dark theme default** | Matches the screenshot; fast clean UI |
| Graph | `@xyflow/react` (React Flow v12) | Declarative nodes/edges; custom node = topic card |
| ORM | **Drizzle** (Prisma acceptable) | SQL-first, lightweight, works well with Neon; drizzle-kit migrations |
| Database | Postgres on Neon; local Postgres via Docker for dev | Zero-ops; free tier sufficient |
| Hosting | Vercel + Neon | Source plan's choice; free tier sufficient |
| Dates | DATE columns + `settings.timezone`; `date-fns` helpers | Simple, bug-resistant |
| Scheduling v1 | Deterministic rule engine (streak + ladder lookup) | Transparent and debuggable |
| Scheduling v2 | SM-2/FSRS behind a feature flag (P4) | Upgrade path without schema break |
| Charts | shadcn charts (recharts) | Consistent look |
| Calendar | Hand-built month grid with `date-fns` | Full control over ring/fill states from the screenshot |

---

## 4. Data model

Single-user schema (no `user_id`). All progress rows are written **only** by the scheduler function — single-writer invariant.

```sql
CREATE TYPE difficulty AS ENUM ('easy','medium','hard');
CREATE TYPE outcome     AS ENUM ('independent','hints','solution','fail');
CREATE TYPE status      AS ENUM ('not_started','attempted','solved','mastered');

CREATE TABLE topics (
  id serial PRIMARY KEY,
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  sort_order int NOT NULL
);

CREATE TABLE problems (
  id serial PRIMARY KEY,
  slug text UNIQUE NOT NULL,              -- neetcode slug
  title text NOT NULL,
  difficulty difficulty NOT NULL,
  topic_id int NOT NULL REFERENCES topics(id),
  order_in_topic int NOT NULL,
  leetcode_url text NOT NULL,
  video_url text,                         -- NeetCode solution video (great for reviews)
  is_premium boolean NOT NULL DEFAULT false,
  pattern_tags text[] NOT NULL DEFAULT '{}',
  UNIQUE (topic_id, order_in_topic)
);

CREATE TABLE progress (
  problem_id int PRIMARY KEY REFERENCES problems(id),
  status status NOT NULL DEFAULT 'not_started',
  first_attempt_at timestamptz,
  last_attempt_at timestamptz,
  solved_at timestamptz,                  -- first independent solve
  next_review_date date,                  -- NULL = no active review
  success_streak int NOT NULL DEFAULT 0,
  total_attempts int NOT NULL DEFAULT 0,
  last_outcome outcome,
  key_insight text,
  common_mistake text,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON progress (next_review_date);

CREATE TABLE attempts (
  id serial PRIMARY KEY,
  problem_id int NOT NULL REFERENCES problems(id),
  attempted_at timestamptz NOT NULL DEFAULT now(),
  study_date date NOT NULL,               -- local calendar date, computed at write time
  outcome outcome NOT NULL,
  duration_seconds int,
  notes text
);
CREATE INDEX ON attempts (problem_id, attempted_at);
CREATE INDEX ON attempts (study_date);

CREATE TABLE settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  timezone text NOT NULL DEFAULT 'America/Los_Angeles',
  daily_new_target int NOT NULL DEFAULT 2,
  daily_review_cap int NOT NULL DEFAULT 20,
  theme text NOT NULL DEFAULT 'dark'
);
```

**Status derivation** (computed by the scheduler, stored on `progress`):

| Status | Rule |
| --- | --- |
| `not_started` | no attempts |
| `attempted` | ≥1 attempt, but no independent solve yet |
| `solved` | ≥1 independent solve |
| `mastered` | `success_streak >= 3` and ≥1 independent solve |

---

## 5. Scheduling engine (the heart of the app)

### 5.1 State

Per problem: `success_streak` (consecutive non-fail outcomes) + `next_review_date`.

### 5.2 Rule table

On each attempt with outcome `O`, interval = ladder lookup indexed by current streak; then streak updates.

| Outcome | Meaning at review time | Interval (days) | Streak after |
| --- | --- | --- | --- |
| `independent` | solved independently | `L_ind[min(streak,2)]` = 7, 30, 90 | +1 |
| `hints` | solved with hints | `L_hints[min(streak,3)]` = 2, 7, 21, 60 | +1 |
| `solution` | needed the solution | `L_sol[min(streak,4)]` = 1, 3, 7, 21, 60 | +1 |
| `fail` | failed the review | 1 (always) | reset to 0 |

`next_review_date = today + interval` (today = study day, §6).

### 5.3 Worked example

| Day | Outcome | Streak before | Interval | Next review | Streak after |
| --- | --- | --- | --- | --- | --- |
| 1 | solution | 0 | 1 d | day 2 | 1 |
| 2 | hints | 1 | 7 d | day 9 | 2 |
| 9 | independent | 2 | 90 d | day 99 | 3 |
| 99 | fail | 3 | 1 d | day 100 | 0 |
| 100 | independent | 0 | 7 d | day 107 | 1 |

### 5.4 New-problem recommendations

Walk topics in roadmap order; within a topic, by `order_in_topic`; pick the first `N` unsolved problems, where `N = settings.daily_new_target` (default 2). No topic gating in v1 (topic locking is a P2 option); the roadmap is guidance, not a lock.

### 5.5 Edge cases (must be covered by tests)

- **Same-day re-attempt:** allowed; last outcome wins; reschedule from today (not from the earlier schedule).
- **Overdue attempt:** reschedule from today, never from the missed due date.
- **First attempt:** streak starts at 0, so a first `solution` outcome → +1 day; escalation requires consecutive successes.
- **Attempt on a problem with no active review:** any attempt (re)activates scheduling.
- **Backfill:** not supported in v1 — attempts are logged in the moment from the problem or review screen; the calendar is read-only.

### 5.6 Implementation contract

```ts
// lib/scheduler.ts — pure function, zero I/O, fully unit-tested
export type Outcome = 'independent' | 'hints' | 'solution' | 'fail';

export function schedule(input: {
  currentStreak: number;
  lastOutcome: Outcome | null;
  today: Date;            // study day
}, outcome: Outcome): {
  nextReviewDate: Date;
  successStreak: number;
  status: Status;
};
```

---

## 6. Study day, streaks, calendar rules

- **Study day** = local calendar date in `settings.timezone`; v1 boundary is midnight (configurable hour later if needed).
- `attempts.study_date` is written at insert time from server clock + configured timezone.
- **Due** = `next_review_date <= today`. **Overdue** = `next_review_date < today` and no attempt logged today.
- **Streak** = consecutive study days with ≥1 attempt. Today with no activity yet does **not** break the streak; a fully missed past day does (from the day after).
- **Best streak** = max historical run over `DISTINCT study_date` values.
- **Countdown widget** = time until next local midnight; recomputed client-side every second (matches the "14:21:26 left" in the screenshot).

---

## 7. Screens

### 7.1 Dashboard (the screenshot — primary reference)

- **Layout:** left ~65% roadmap canvas; right column stack: ProgressCard → Calendar → StreakPanel → TodayQueue. Top bar: logo, search, profile. Dark theme default.
- **ProgressCard:** Easy / Medium / Hard solved counts, total solved + completion ring (150), topic dropdown ("NeetCode 150"), icon actions (shuffle, refresh, reset, help, settings).
- **Calendar card:** month grid, day states below, countdown to midnight in the header.
- **StreakPanel:** current streak / best streak.
- **TodayQueue:** compact list of due reviews + recommended new; "Start review session" button.
- **Recent activity strip** (optional): the small decorative shapes along the bottom of the screenshot — render as a recent-activity timeline if cheap, otherwise skip.

### 7.2 Problems list

- Table: title, topic, difficulty, status, next review (relative), streak.
- Filters: topic, difficulty, status, due today, overdue, mastered.
- Search: title + pattern tags.

### 7.3 Problem detail

- Header: title, difficulty chip, topic, LeetCode link, NeetCode video link, premium badge.
- Rate attempt panel: 4 outcome buttons + optional note + optional duration.
- Schedule card: next review date, streak, status.
- Notes: key insight, common mistake, pattern tags, freeform notes.
- Attempt history timeline.

### 7.4 Review session

- Queue of due problems, one card at a time, progress "3 / 12".
- Per problem: open LeetCode link → rate outcome → optional note → next. Keyboard shortcuts `1–4`.
- End screen: summary (reviewed N, next-due spread, streak status).

### 7.5 Analytics

Solved over time (stacked by difficulty), reviews per week, per-topic completion %, overdue backlog trend, difficulty split. Entries derived entirely from `attempts` — no separate tracking.

### 7.6 Settings

Timezone, daily new target (default 2), daily review cap (default 20), theme, export/import JSON, reset data (danger zone).

### Calendar day states (from the screenshot)

| State | Visual | Meaning |
| --- | --- | --- |
| Today | blue ring | current day |
| Selected | strong blue circle | day being viewed |
| Studied | green fill/accent | ≥1 attempt logged that day |
| Due, not cleared | red dashed ring | had due reviews, none logged that day |
| Future | plain number | no data |
| Missed | dimmed | past day, no activity, nothing due |

---

## 8. Roadmap graph spec

- **Source:** `seed/roadmap.json` — `{ topics: [{ id, label, x, y }], edges: [{ from, to }] }`. Positions authored to match the screenshot layout.
- **Draft dependency edges** (verify against neetcode.io/roadmap during seeding — the graph is data-driven, so corrections are trivial):
  - Arrays & Hashing → Two Pointers, Stack
  - Two Pointers → Binary Search, Sliding Window, Linked List
  - Linked List → Trees
  - Trees → Tries, Heap/PQ, Backtracking, 1-D DP
  - Backtracking → Graphs; Graphs → Advanced Graphs
  - Heap/PQ → Greedy, Intervals
  - 1-D DP → 2-D DP; 2-D DP → Math & Geometry
  - Bit Manipulation: verify parent edge
- **Node states:** grey = not started · blue = in progress · green = complete (all topic problems ≥ solved) · orange badge = overdue reviews in topic.
- **Interactions:** click node → side panel with topic stats (solved/total, due count, next recommended) and "filter problems" action.

---

## 9. API surface

Mutations via **server actions** (App Router); reads via route handlers for client components.

| Kind | Name | Purpose |
| --- | --- | --- |
| action | `logAttempt(problemId, outcome, { note?, durationSec? })` | Writes attempt, runs scheduler, updates progress |
| action | `updateNotes(problemId, fields)` | Key insight / mistake / tags / notes |
| action | `updateSettings(partial)` | Settings |
| route | `GET /api/queue/today` | Due reviews + new suggestions |
| route | `GET /api/topics` | Topics with progress rollups |
| route | `GET /api/calendar?month=YYYY-MM` | Day states for the month |
| route | `GET /api/analytics/summary` | Chart data |
| route | `GET /api/export` · action `importData(json)` | Backup / restore |

---

## 10. Seed data

- **`seed/problems.json`** — 150 entries: `{ slug, title, difficulty, topic, order, leetcodeUrl, neetcodeUrl?, isPremium, patternTags[] }`, authored from the public NeetCode 150 list.
- **`seed/roadmap.json`** — node positions + edges (screenshot layout).
- **`seed/seed.ts`** — idempotent upserts by slug.
- **Integrity test** asserts: 150 problems; difficulty split 28/101/21; per-topic counts sum to 150.

| Topic | Count | | Topic | Count |
| --- | --- | --- | --- | --- |
| Arrays & Hashing | 9 | | Backtracking | 10 |
| Two Pointers | 5 | | Graphs | 13 |
| Stack | 6 | | Advanced Graphs | 6 |
| Binary Search | 7 | | 1-D Dynamic Programming | 12 |
| Sliding Window | 6 | | 2-D Dynamic Programming | 11 |
| Linked List | 11 | | Greedy | 8 |
| Trees | 15 | | Intervals | 6 |
| Tries | 3 | | Bit Manipulation | 7 |
| Heap / Priority Queue | 7 | | Math & Geometry | 8 |
| **Total** | | | | **150** (28 E / 101 M / 21 H) |

---

## 11. Folder structure

```
leet_anki/
├─ app/
│  ├─ (app)/page.tsx                 # dashboard
│  ├─ problems/page.tsx              # list
│  ├─ problems/[slug]/page.tsx       # detail
│  ├─ review/page.tsx                # review session
│  ├─ analytics/page.tsx
│  ├─ settings/page.tsx
│  ├─ actions.ts                     # server actions
│  └─ api/queue|topics|calendar|analytics|export/route.ts
├─ components/
│  ├─ roadmap/                       # RoadmapGraph, TopicNode
│  ├─ dashboard/                     # ProgressCard, StreakPanel, Calendar, TodayQueue, Countdown
│  ├─ problem/                       # AttemptButtons, NotesEditor, AttemptHistory
│  └─ ui/                            # shadcn
├─ lib/
│  ├─ scheduler.ts                   # pure rule engine (unit-tested)
│  ├─ dates.ts                       # study-day helpers (unit-tested)
│  ├─ streaks.ts                     # streak calc (unit-tested)
│  ├─ db/ (schema.ts, client.ts)
│  └─ queries.ts
├─ seed/ (problems.json, roadmap.json, seed.ts)
├─ tests/ (scheduler.test.ts, dates.test.ts, streaks.test.ts, seed.test.ts)
├─ middleware.ts                     # passcode gate
└─ PLAN.md
```

---

## 12. Phases & milestones

### Phase 0 — Scaffold & seed (0.5–1 day)

- [ ] Next.js 15 + TS + Tailwind v4 + shadcn/ui, dark theme
- [ ] Drizzle + local Postgres (Docker); schema migrated
- [ ] `seed/problems.json` (150), `seed/roadmap.json`, seed script
- [ ] Vitest wired + CI (lint, typecheck, tests)

**DoD:** `pnpm dev` boots; `/problems` renders all 150 seeded problems; `pnpm test` green including seed integrity.

### Phase 1 — Core loop MVP (3–5 days) — *usable standalone*

- [ ] Passcode gate middleware
- [ ] Problems list (filters + search) and problem detail (rate attempt, notes, history)
- [ ] `scheduler.ts` + table-driven tests (all outcomes × streaks 0–5, restarts, overdue, same-day)
- [ ] Review session page (queue, 1-click rating, keyboard shortcuts, summary)
- [ ] Today queue (`GET /api/queue/today`): due reviews + recommended new
- [ ] Basic dashboard: ProgressCard + TodayQueue + streak counts

**DoD:** full loop works — solve → rate → scheduled → appears due on the correct day; scheduler tests exhaustive; streak counts correctly across midnight boundary.

### Phase 2 — Roadmap graph + dashboard finalization (2–3 days)

- [ ] React Flow canvas from `roadmap.json`, static positions
- [ ] Node states (grey/blue/green/orange) connected to live DB state
- [ ] Topic side panel with stats + "filter problems"
- [ ] Dashboard layout matches the screenshot at ≥1280 px; Calendar + StreakPanel + countdown widgets

**DoD:** node colors match DB state in real time; clicking a topic filters the problems list; dashboard visually matches the reference.

### Phase 3 — Calendar, streaks, analytics, backup (2 days)

- [ ] Month calendar with exact day states (ring/fill rules §7.4); month navigation
- [ ] Streak panel (current/best) with edge cases tested (month boundary, missed day, empty today)
- [ ] Analytics page (5 charts)
- [ ] Export/import JSON round-trip

**DoD:** calendar states verified against seeded attempt history; export → import reproduces all state; charts query fast locally.

### Phase 4 — Extras (each independently shippable)

- [ ] Reminders (email via Resend and/or PWA push)
- [ ] Mobile responsive with tab navigation
- [ ] Mock interview mode (random pick, timer, hints disabled)
- [ ] Pattern mastery scores; random review mode
- [ ] SM-2/FSRS scheduler behind a feature flag

---

## 13. Testing strategy

- **Unit (Vitest):** `scheduler.ts` (table-driven: every outcome × streak 0–5; first attempt; overdue; same-day re-attempt; fail reset), `dates.ts` (timezone, DST), `streaks.ts` (gaps, month boundaries, empty today).
- **Data integrity:** seed test (counts, enum validity, URL presence, premium flags).
- **E2E (Playwright, P2+):** smoke — log an attempt with a mocked clock, verify it appears due the next study day; export/import round-trip.
- **CI:** GitHub Actions on push — lint + typecheck + unit tests.

---

## 14. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Scope creep (graph/calendar/analytics) | MVP never ships | Phase gates; Phase 1 is independently useful |
| Manual logging friction | App abandoned | 1-click rating, keyboard shortcuts, queue-first UX |
| Scheduler bugs corrupt schedules | Lost trust | Pure function + exhaustive table tests; export available |
| Data loss | Catastrophic for a tracker | Export/import in P3; weekly auto-export cron in P4 |
| Timezone/DST bugs | Wrong due dates | DATE-only storage; all math via `dates.ts`; tests |
| Link rot (LeetCode/NeetCode URLs) | Broken links only | Seeded once; integrity test reminders; low severity |

---

## 15. Open questions

1. Single-user + passcode gate OK (recommended), or leave it wide open / local-only?
2. Deploy to Vercel + Neon from day 1, or develop locally first and deploy at end of Phase 1 (recommended)?
3. Fail behavior: full streak reset (recommended, matches source plan) vs demote one rung?
4. Study-day boundary: midnight (recommended for v1) vs configurable like 4am?
5. Reminders: email (Resend) vs PWA push vs none for v1 (recommended: none, add in P4)?
6. Confirm default pace: 2 new problems/day, review cap 20/day?

---

## 16. Definition of done — overall

The app is done when: all 150 problems are seeded and correct; the daily loop takes under a minute of overhead; reviews land on the right days (proven by tests); the dashboard matches the reference screenshot; and a JSON export fully restores all progress.

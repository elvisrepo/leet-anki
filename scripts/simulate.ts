import { asc, count, eq, isNotNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../lib/db/schema';
import type { Difficulty, Outcome } from '../lib/db/schema';
import { addDaysStr, todayInTz, type DateStr } from '../lib/dates';
import { deriveStatus, LADDERS, schedule } from '../lib/scheduler';
import { computeStreaks } from '../lib/streaks';
import { deleteRecordingFiles } from '../lib/recording-storage';

try {
  process.loadEnvFile('.env');
} catch {
  // env vars provided by the environment
}

const SEED = 20261016;
const HISTORY_DAYS = 56;
const REST_DAY_CHANCE = 0.12;
const REVIEW_SKIP_CHANCE = 0.12;

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(SEED);

const OUTCOMES: Outcome[] = ['independent', 'hints', 'solution', 'fail'];

const FIRST_ATTEMPT_WEIGHTS: Record<Difficulty, number[]> = {
  easy: [55, 30, 12, 3],
  medium: [35, 30, 25, 10],
  hard: [18, 27, 35, 20],
};

const REVIEW_WEIGHTS: Record<Difficulty, number[]> = {
  easy: [60, 25, 10, 5],
  medium: [40, 30, 20, 10],
  hard: [20, 30, 32, 18],
};

function pickOutcome(weights: number[]): Outcome {
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll < 0) return OUTCOMES[i];
  }
  return OUTCOMES[OUTCOMES.length - 1];
}

interface SimState {
  id: number;
  slug: string;
  difficulty: Difficulty;
  streak: number;
  hasSolved: boolean;
  next: DateStr;
  total: number;
  solvedAt: Date | null;
  first: Date;
  last: Date;
  lastOutcome: Outcome;
}

const FLAVOR: Record<string, { insight: string; mistake: string; notes: string }> = {
  'two-sum': {
    insight: 'One pass with a hash map: check for (target − x) before inserting x.',
    mistake: 'Scanning the array twice instead of trade space for a single pass.',
    notes: 'Complement-first ordering avoids matching an element with itself.',
  },
  'best-time-to-buy-and-sell-stock': {
    insight: 'Track running minimum price; max profit = max(price − minSoFar).',
    mistake: 'Trying every pair (O(n²)) instead of one pass.',
    notes: 'Equivalent to Kadane on price differences.',
  },
  'contains-duplicate': {
    insight: 'A set answers membership in O(1) — build it while scanning.',
    mistake: 'Sorting first; O(n log n) when a set is enough.',
    notes: '',
  },
  'longest-substring-without-repeating-characters': {
    insight: 'Sliding window: move left past the last occurrence of the repeated char.',
    mistake: 'Shrinking the window one step at a time instead of jumping left = lastIndex + 1.',
    notes: 'Store char → index in the window, not just a seen-set.',
  },
  'reverse-linked-list': {
    insight: 'Three pointers: prev / curr / next; flip curr.next each step.',
    mistake: 'Losing the rest of the list by advancing curr before saving next.',
    notes: 'Recursive version is elegant but O(n) stack.',
  },
  'climbing-stairs': {
    insight: 'It is Fibonacci: ways(n) = ways(n−1) + ways(n−2).',
    mistake: 'Exponential recursion without memoization.',
    notes: 'Two rolling variables is enough.',
  },
  'coin-change': {
    insight: 'dp[amount] = min coins; iterate coins outside, amounts inside.',
    mistake: 'Treating it as greedy — greedy fails for arbitrary denominations.',
    notes: 'Initialize dp with amount + 1 as a sentinel for unreachable.',
  },
  'number-of-islands': {
    insight: 'DFS/BFS flood fill on finding a "1", counting components.',
    mistake: 'Forgetting to mark visited before enqueueing → duplicate visits.',
    notes: 'Union-find also works but is overkill here.',
  },
  'valid-anagram': {
    insight: 'Count characters (26-array or hash map) and compare.',
    mistake: 'Sorting both strings; fine but O(n log n).',
    notes: 'Early exit on length mismatch.',
  },
  'product-of-array-except-self': {
    insight: 'Prefix products left-to-right, then suffix products right-to-left, in one output array.',
    mistake: 'Using division — breaks with zeros and is disallowed.',
    notes: 'No extra arrays beyond the output.',
  },
};

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');

  const client = postgres(databaseUrl, { max: 1 });
  const db = drizzle(client, { schema });

  const [settingsRow] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  const timezone = settingsRow?.timezone ?? 'Europe/Paris';
  const today = todayInTz(timezone);
  const yesterday = addDaysStr(today, -1);
  const start = addDaysStr(today, -HISTORY_DAYS);

  const problems = await db
    .select({
      id: schema.problems.id,
      slug: schema.problems.slug,
      difficulty: schema.problems.difficulty,
      topicSort: schema.topics.sortOrder,
      orderInTopic: schema.problems.orderInTopic,
    })
    .from(schema.problems)
    .innerJoin(schema.topics, eq(schema.problems.topicId, schema.topics.id))
    .orderBy(asc(schema.topics.sortOrder), asc(schema.problems.orderInTopic));

  const recordingFiles = (
    await db
      .select({ fileName: schema.attemptRecordings.fileName })
      .from(schema.attemptRecordings)
      .where(isNotNull(schema.attemptRecordings.fileName))
  ).flatMap((row) => row.fileName ?? []);

  await db.delete(schema.attemptRecordings);
  await db.delete(schema.attempts);
  await db.delete(schema.progress);
  await deleteRecordingFiles(recordingFiles).catch((error) => {
    console.error('Could not remove recording files', error);
  });

  const states = new Map<number, SimState>();
  type AttemptInsert = typeof schema.attempts.$inferInsert & { attemptedAt: Date };
  const attemptRows: AttemptInsert[] = [];
  let nextNewIndex = 0;

  const applyAttempt = (state: SimState, outcome: Outcome, day: DateStr) => {
    const scheduled = schedule(
      {
        currentStreak: state.streak,
        hasSolvedIndependently: state.hasSolved,
        totalAttempts: state.total,
      },
      outcome,
      day,
    );

    const at = new Date(`${day}T${String(9 + Math.floor(rng() * 13)).padStart(2, '0')}:${String(Math.floor(rng() * 60)).padStart(2, '0')}:00Z`);

    if (state.total === 0) state.first = at;
    if (outcome === 'independent' && !state.hasSolved) state.solvedAt = at;
    state.streak = scheduled.successStreak;
    state.hasSolved = scheduled.hasSolvedIndependently;
    state.next = scheduled.nextReviewDate;
    state.total = scheduled.totalAttempts;
    state.last = at;
    state.lastOutcome = outcome;

    attemptRows.push({
      problemId: state.id,
      attemptedAt: at,
      studyDate: day,
      outcome,
      durationSeconds: null,
      notes: null,
    });
  };

  const introduce = (problem: (typeof problems)[number], day: DateStr) => {
    const state: SimState = {
      id: problem.id,
      slug: problem.slug,
      difficulty: problem.difficulty,
      streak: 0,
      hasSolved: false,
      next: day,
      total: 0,
      solvedAt: null,
      first: new Date(`${day}T18:00:00Z`),
      last: new Date(`${day}T18:00:00Z`),
      lastOutcome: 'solution',
    };
    states.set(problem.id, state);
    applyAttempt(state, pickOutcome(FIRST_ATTEMPT_WEIGHTS[problem.difficulty]), day);
  };

  let currentDay = start;
  while (currentDay <= today) {
    const forceStudy =
      currentDay === today ||
      currentDay === yesterday ||
      currentDay === addDaysStr(today, -2);
    const studyDay = forceStudy || rng() > REST_DAY_CHANCE;

    if (studyDay) {
      const nearEnd = currentDay >= addDaysStr(today, -4);
      for (const state of states.values()) {
        if (state.next <= currentDay) {
          const skipChance = nearEnd ? 0.05 : REVIEW_SKIP_CHANCE;
          if (rng() < skipChance) continue;
          applyAttempt(state, pickOutcome(REVIEW_WEIGHTS[state.difficulty]), currentDay);
        }
      }

      const problemsBefore = nextNewIndex;
      if (nextNewIndex < problems.length) {
        const roll = rng();
        const newCount = roll < 0.35 ? 1 : roll < 0.5 ? 2 : 0;
        for (let i = 0; i < newCount && nextNewIndex < problems.length; i++) {
          introduce(problems[nextNewIndex++], currentDay);
        }
      }
      // Guarantee the last days count as study days so the streak UI has data.
      if (forceStudy && nextNewIndex === problemsBefore && nextNewIndex < problems.length) {
        introduce(problems[nextNewIndex++], currentDay);
      }
    }

    currentDay = addDaysStr(currentDay, 1);
  }

  // Tail pass: leave a realistic queue waiting for "today".
  // Appends a final attempt to selected problems at `today - interval - lag`, so their
  // next_review_date lands on today (lag 0) or a few days overdue (lag > 0).
  const tailLadders: [Outcome, number[]][] = [
    ['independent', LADDERS.independent],
    ['hints', LADDERS.hints],
    ['solution', LADDERS.solution],
  ];
  const tailLagTargets = [0, 0, 1, 0, 2, 0, 1, 3, 0, 2, 0, 1, 0, 4, 0, 1];
  let tailIndex = 0;
  let madeDue = 0;
  let madeOverdue = 0;

  for (const state of states.values()) {
    if (tailIndex >= tailLagTargets.length) break;
    if (state.next > today) {
      const lag = tailLagTargets[tailIndex];
      const lastDay = state.last.toISOString().slice(0, 10);
      for (const [outcome, ladder] of tailLadders) {
        const interval = ladder[Math.min(state.streak, ladder.length - 1)];
        const attemptDay = addDaysStr(today, -(interval + lag));
        if (attemptDay > lastDay && attemptDay >= start) {
          applyAttempt(state, outcome, attemptDay);
          tailIndex++;
          if (lag === 0) madeDue++;
          else madeOverdue++;
          break;
        }
      }
    }
  }

  attemptRows.sort((a, b) => a.attemptedAt.getTime() - b.attemptedAt.getTime());

  await db.transaction(async (tx) => {
    const chunkSize = 200;
    for (let i = 0; i < attemptRows.length; i += chunkSize) {
      await tx.insert(schema.attempts).values(attemptRows.slice(i, i + chunkSize));
    }

    const progressRows: (typeof schema.progress.$inferInsert)[] = [];
    for (const state of states.values()) {
      if (state.total === 0) continue;
      const flavor = FLAVOR[state.slug];
      progressRows.push({
        problemId: state.id,
        status: deriveStatus(state.streak, state.hasSolved),
        firstAttemptAt: state.first,
        lastAttemptAt: state.last,
        solvedAt: state.solvedAt,
        nextReviewDate: state.next,
        successStreak: state.streak,
        totalAttempts: state.total,
        lastOutcome: state.lastOutcome,
        keyInsight: flavor?.insight ?? null,
        commonMistake: flavor?.mistake ?? null,
        notes: flavor?.notes ?? null,
        updatedAt: state.last,
      });
    }

    for (let i = 0; i < progressRows.length; i += chunkSize) {
      await tx.insert(schema.progress).values(progressRows.slice(i, i + chunkSize));
    }
  });

  const [started] = await db.select({ n: count() }).from(schema.progress);
  const [due] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.progress)
    .where(sql`${schema.progress.nextReviewDate} <= ${today}::date`);
  const [overdue] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.progress)
    .where(sql`${schema.progress.nextReviewDate} < ${today}::date`);
  const dateRows = await db.selectDistinct({ d: schema.attempts.studyDate }).from(schema.attempts);
  const streaks = computeStreaks(
    dateRows.map((r) => r.d),
    today,
  );

  console.log(`Simulated ${HISTORY_DAYS} days of study ending ${today} (${timezone}).`);
  console.log(`Problems started: ${started.n} / ${problems.length}`);
  console.log(`Attempts logged:  ${attemptRows.length}`);
  console.log(`Due today:        ${due.n} (of which ${overdue.n} overdue)`);
  console.log(`Tail pass:        appended ${madeDue} due-today + ${madeOverdue} overdue attempts`);
  console.log(`Current streak:   ${streaks.current} days (best ${streaks.best})`);

  await client.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

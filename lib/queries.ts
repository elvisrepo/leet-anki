import { createHash } from 'node:crypto';
import { planningBoards } from './db/schema';
import { emptyPlanningBoard } from './planning/model';
import { focusWorkdays, focusPreferences } from './db/schema';
import { DEFAULT_FOCUS_GOAL } from './focus/model';
import { notebookAssetIds, remapNotebookAssets } from './notebook-assets';
import { exportRecall, restoreRecall } from './recall-storage';
import { exportMistakes, restoreMistakes } from './mistake-storage';
import { exportBehavioral, restoreBehavioral } from './behavioral/backup-storage';
import { exportStudy, prepareStudyRestore, restoreStudy, type StudyPdfSources } from './study-backup-storage';
import { exportInsightsByAttempt, restoreAttemptInsights } from './ai-insights/backup';
import type { InsightBackup } from './ai-insights/contracts';
import { deleteStudyFile } from './study-storage';
import { flushKnowledgeIndex } from './knowledge-index';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';
import type { DateStr } from './dates';
import { computeCalendarMonth, type CalendarDayAttempt, type CalendarPayload } from './calendar';
import type { AnalyticsRow, PatternMasteryRow, SolvedHistoryRow, AnalyticsProblemProgress } from './analytics';
import type { ExportAttemptAudio, ExportPayload, ExportProgressRow } from './backup';
import { sceneHasElements, type DesignReferenceImage, type DesignReview } from './design';
import { journalPreviewText } from './journal-workspace';
import { normalizeTags } from './knowledge';
import { newTextBlock, validateBlocks, type JournalBlock } from './journal';
import { db } from './db/client';
import { canonicalizeDocumentBlocks } from './knowledge-queries';
import { classifyTopic, type RoadmapData } from './roadmap';
import roadmapJson from '../seed/roadmap.json';
import { PROBLEM_LISTS, type ProblemListFilter, type ProblemListSlug } from './problem-lists';
import {
  attemptRecordings,
  attempts,
  designBoards,
  journalAssets,
  journalEntries,
  knowledgeNotes,
  knowledgeNotePins,
  knowledgeFolders,
  problemCode,
  problemDescriptions,
  problemSolutionNotes,
  problemLists,
  problemListMemberships,
  problems,
  progress,
  settings,
  topics,
  type Difficulty,
  type Outcome,
  type Status,
  type Track,
} from './db/schema';
import { computeStreaks } from './streaks';
import { deleteRecordingFiles } from './recording-storage';
import { prepareRecordingRestore, type RecordingSources } from './recording-backup-storage';
import type { WorkingCode } from './workspace-backup';

export interface AppSettings {
  timezone: string;
  dailyNewTarget: number;
  dailyReviewCap: number;
  theme: string;
  scheduler: 'ladder' | 'sm2';
}

export async function getSettings(): Promise<AppSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!row) {
    return {
      timezone: 'America/Los_Angeles',
      dailyNewTarget: 2,
      dailyReviewCap: 20,
      theme: 'dark',
      scheduler: 'ladder',
    };
  }
  return { ...row, scheduler: row.scheduler === 'sm2' ? 'sm2' : 'ladder' };
}

export interface ProblemListItem {
  id: number;
  slug: string;
  title: string;
  track: Track;
  difficulty: Difficulty;
  topicSlug: string;
  topicName: string;
  orderInTopic: number;
  leetcodeUrl: string;
  neetcodeUrl: string | null;
  isPremium: boolean;
  patternTags: string[];
  status: Status;
  nextReviewDate: DateStr | null;
  successStreak: number;
  totalAttempts: number;
  lastOutcome: Outcome | null;
  solvedAt: Date | null;
  keyInsight: string | null;
  commonMistake: string | null;
  notes: string | null;
  notesFormat?: 'plain' | 'markdown' | null;
}

const problemSelection = {
  id: problems.id,
  slug: problems.slug,
  title: problems.title,
  track: problems.track,
  difficulty: problems.difficulty,
  topicSlug: topics.slug,
  topicName: topics.name,
  orderInTopic: problems.orderInTopic,
  leetcodeUrl: problems.leetcodeUrl,
  neetcodeUrl: problems.neetcodeUrl,
  isPremium: problems.isPremium,
  patternTags: problems.patternTags,
  status: progress.status,
  nextReviewDate: progress.nextReviewDate,
  successStreak: progress.successStreak,
  totalAttempts: progress.totalAttempts,
  lastOutcome: progress.lastOutcome,
  solvedAt: progress.solvedAt,
  keyInsight: progress.keyInsight,
  commonMistake: progress.commonMistake,
  notes: progress.notes, notesFormat: progress.notesFormat,
};

interface RawProblemRow {
  id: number;
  slug: string;
  title: string;
  track: string;
  difficulty: Difficulty;
  topicSlug: string;
  topicName: string;
  orderInTopic: number;
  leetcodeUrl: string;
  neetcodeUrl: string | null;
  isPremium: boolean;
  patternTags: string[];
  status: Status | null;
  nextReviewDate: string | null;
  successStreak: number | null;
  totalAttempts: number | null;
  lastOutcome: Outcome | null;
  solvedAt: Date | null;
  keyInsight: string | null;
  commonMistake: string | null;
  notes: string | null;
  notesFormat?: 'plain' | 'markdown' | null;
}

function mapProblemRow(row: RawProblemRow): ProblemListItem {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    track: row.track === 'design' ? 'design' : 'dsa',
    difficulty: row.difficulty,
    topicSlug: row.topicSlug,
    topicName: row.topicName,
    orderInTopic: row.orderInTopic,
    leetcodeUrl: row.leetcodeUrl,
    neetcodeUrl: row.neetcodeUrl,
    isPremium: row.isPremium,
    patternTags: row.patternTags,
    status: row.status ?? 'not_started',
    nextReviewDate: row.nextReviewDate ?? null,
    successStreak: row.successStreak ?? 0,
    totalAttempts: row.totalAttempts ?? 0,
    lastOutcome: row.lastOutcome ?? null,
    solvedAt: row.solvedAt ?? null,
    keyInsight: row.keyInsight ?? null,
    commonMistake: row.commonMistake ?? null,
    notes: row.notes ?? null, notesFormat: row.notesFormat ?? 'plain',
  };
}

/** EXISTS keeps one row per canonical problem, including problems shared by lists. */
function inProblemList(list?: ProblemListFilter): SQL | undefined {
  if (!list || list === 'all') return undefined;
  return sql`exists (
    select 1 from ${problemListMemberships}
    inner join ${problemLists} on ${problemLists.id} = ${problemListMemberships.listId}
    where ${problemListMemberships.problemId} = ${problems.id} and ${problemLists.slug} = ${list}
  )`;
}

export async function getProblemListSummaries() {
  const rows = await db.select({
    slug: problemLists.slug,
    total: count(problems.id),
    solved: sql<number>`count(case when ${progress.solvedAt} is not null then 1 end)::int`,
  }).from(problemLists)
    .leftJoin(problemListMemberships, eq(problemListMemberships.listId, problemLists.id))
    .leftJoin(problems, eq(problems.id, problemListMemberships.problemId))
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .groupBy(problemLists.id);
  return PROBLEM_LISTS.map((list) => {
    const row = rows.find((row) => row.slug === list.slug);
    return { ...list, solved: row?.solved ?? 0, total: Number(row?.total ?? 0) };
  });
}

export interface ProblemFilters {
  track?: 'dsa' | 'design';
  list?: ProblemListFilter;
  topic?: string;
  difficulty?: Difficulty;
  status?: Status;
  due?: 'today' | 'overdue';
  q?: string;
}

export async function getProblemsWithProgress(
  today: DateStr,
  filters: ProblemFilters = {},
): Promise<ProblemListItem[]> {
  const conditions: (SQL | undefined)[] = [inProblemList(filters.list)];
  if (filters.track) conditions.push(eq(problems.track, filters.track));
  if (filters.topic) conditions.push(eq(topics.slug, filters.topic));
  if (filters.difficulty) conditions.push(eq(problems.difficulty, filters.difficulty));
  if (filters.status) {
    conditions.push(sql`coalesce(${progress.status}, 'not_started') = ${filters.status}`);
  }
  if (filters.due === 'today') conditions.push(sql`${progress.nextReviewDate} <= ${today}::date`);
  if (filters.due === 'overdue') conditions.push(sql`${progress.nextReviewDate} < ${today}::date`);
  if (filters.q) {
    const like = `%${filters.q}%`;
    conditions.push(
      sql`(${problems.title} ILIKE ${like} OR EXISTS (SELECT 1 FROM unnest(${problems.patternTags}) AS tag WHERE tag ILIKE ${like}))`,
    );
  }

  const rows = await db
    .select(problemSelection)
    .from(problems)
    .innerJoin(topics, eq(problems.topicId, topics.id))
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(topics.sortOrder), asc(problems.orderInTopic));

  return rows.map(mapProblemRow);
}

export interface ProblemCard {
  id: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  status: Status;
}

export async function getProblemCards(ids: number[]): Promise<ProblemCard[]> {
  const unique = [...new Set(ids)].filter((id) => Number.isInteger(id) && id > 0);
  if (unique.length === 0) return [];
  const rows = await db
    .select({
      id: problems.id,
      slug: problems.slug,
      title: problems.title,
      difficulty: problems.difficulty,
      status: progress.status,
    })
    .from(problems)
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .where(inArray(problems.id, unique));
  return rows.map((row) => ({ ...row, status: row.status ?? 'not_started' }));
}

export interface TopicSummary {
  id: number;
  slug: string;
  name: string;
  sortOrder: number;
  total: number;
  solved: number;
  mastered: number;
  solvedWithoutMastery: number;
  started: number;
  dueCount: number;
  overdueCount: number;
}

export async function getTopicSummaries(today: DateStr, list?: ProblemListFilter, track?: 'dsa' | 'design'): Promise<TopicSummary[]> {
  const rows = await db
    .select({
      id: topics.id,
      slug: topics.slug,
      name: topics.name,
      sortOrder: topics.sortOrder,
      total: count(problems.id),
      solved: sql<number>`count(case when ${progress.solvedAt} is not null then 1 end)::int`,
      mastered: sql<number>`count(*) filter (where ${progress.status} = 'mastered')::int`,
      solvedWithoutMastery: sql<number>`count(*) filter (where ${progress.solvedAt} is not null and ${progress.status} <> 'mastered')::int`,
      started: sql<number>`count(${progress.problemId})::int`,
      dueCount: sql<number>`count(case when ${progress.nextReviewDate} <= ${today}::date then 1 end)::int`,
      overdueCount: sql<number>`count(case when ${progress.nextReviewDate} < ${today}::date then 1 end)::int`,
    })
    .from(topics)
    .leftJoin(problems, and(eq(problems.topicId, topics.id), inProblemList(list), track ? eq(problems.track, track) : undefined))
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .groupBy(topics.id)
    .orderBy(asc(topics.sortOrder));

  return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

async function getTopicNextUnsolved(list?: ProblemListFilter): Promise<Map<string, { slug: string; title: string }>> {
  const rows = await db
    .selectDistinctOn([problems.topicId], {
      topicSlug: topics.slug,
      slug: problems.slug,
      title: problems.title,
    })
    .from(problems)
    .innerJoin(topics, eq(problems.topicId, topics.id))
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .where(and(isNull(progress.solvedAt), inProblemList(list)))
    .orderBy(problems.topicId, asc(problems.orderInTopic));

  return new Map(rows.map((r) => [r.topicSlug, { slug: r.slug, title: r.title }]));
}

export async function getRoadmap(today: DateStr, list: ProblemListSlug = 'neetcode-150'): Promise<RoadmapData> {
  const [summaries, nextUnsolved] = await Promise.all([
    getTopicSummaries(today, list),
    getTopicNextUnsolved(list),
  ]);

  const bySlug = new Map(summaries.map((s) => [s.slug, s]));
  const nodes = roadmapJson.nodes.map((n) => {
    const s = bySlug.get(n.id);
    const total = s?.total ?? 0;
    const solved = s?.solved ?? 0;
    const started = s?.started ?? 0;
    return {
      id: n.id,
      label: s?.name ?? n.id,
      x: n.x,
      y: n.y,
      total,
      solved,
      mastered: s?.mastered ?? 0,
      solvedWithoutMastery: s?.solvedWithoutMastery ?? 0,
      dueCount: s?.dueCount ?? 0,
      overdueCount: s?.overdueCount ?? 0,
      state: classifyTopic({ total, solved, started }),
      nextProblem: nextUnsolved.get(n.id) ?? null,
    };
  });

  return { canvas: roadmapJson.meta.canvas, nodes, edges: roadmapJson.edges };
}

export async function getCalendarPayload(
  today: DateStr,
  year: number,
  month: number,
): Promise<CalendarPayload> {
  const rows = await db
    .select({
      problemId: attempts.problemId,
      studyDate: attempts.studyDate,
      outcome: attempts.outcome,
      attemptedAt: attempts.attemptedAt,
      slug: problems.slug,
      title: problems.title,
    })
    .from(attempts)
    .innerJoin(problems, eq(attempts.problemId, problems.id))
    .orderBy(asc(attempts.problemId), asc(attempts.studyDate), asc(attempts.attemptedAt));

  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const attemptsByDay: Record<string, CalendarDayAttempt[]> = {};
  for (const r of rows) {
    if (!r.studyDate.startsWith(monthKey)) continue;
    (attemptsByDay[r.studyDate] ??= []).push({ slug: r.slug, title: r.title, outcome: r.outcome });
  }

  return {
    monthKey,
    today,
    month: computeCalendarMonth(today, rows, year, month),
    attemptsByDay,
  };
}

export interface QueueProblem {
  problemId: number;
  slug: string;
  title: string;
  difficulty: Difficulty;
  topicSlug: string;
  topicName: string;
  leetcodeUrl: string;
  neetcodeUrl: string | null;
  isPremium: boolean;
  patternTags: string[];
  nextReviewDate: DateStr | null;
  successStreak: number;
}

export interface TodayQueue {
  reviews: QueueProblem[];
  newProblems: QueueProblem[];
  dueCount: number;
}

/** All problem reviews, matching /review regardless of the selected catalog list. */
export async function getDueProblemCount(today: DateStr): Promise<number> {
  const [due] = await db.select({ n: sql<number>`count(*)::int` }).from(progress)
    .where(sql`${progress.nextReviewDate} <= ${today}::date`);
  return due.n;
}

export async function getTodayQueue(
  today: DateStr,
  reviewCap: number,
  newTarget: number,
  list?: ProblemListFilter,
): Promise<TodayQueue> {
  const reviewRows = await db
    .select({
      problemId: problems.id,
      slug: problems.slug,
      title: problems.title,
      difficulty: problems.difficulty,
      topicSlug: topics.slug,
      topicName: topics.name,
      leetcodeUrl: problems.leetcodeUrl,
      neetcodeUrl: problems.neetcodeUrl,
      isPremium: problems.isPremium,
      patternTags: problems.patternTags,
      nextReviewDate: progress.nextReviewDate,
      successStreak: progress.successStreak,
    })
    .from(problems)
    .innerJoin(topics, eq(problems.topicId, topics.id))
    .innerJoin(progress, eq(progress.problemId, problems.id))
    .where(sql`${progress.nextReviewDate} <= ${today}::date`)
    .orderBy(asc(progress.nextReviewDate), asc(topics.sortOrder), asc(problems.orderInTopic))
    .limit(reviewCap);

  const newRows = await db
    .select({
      problemId: problems.id,
      slug: problems.slug,
      title: problems.title,
      difficulty: problems.difficulty,
      topicSlug: topics.slug,
      topicName: topics.name,
      leetcodeUrl: problems.leetcodeUrl,
      neetcodeUrl: problems.neetcodeUrl,
      isPremium: problems.isPremium,
      patternTags: problems.patternTags,
      nextReviewDate: progress.nextReviewDate,
      successStreak: progress.successStreak,
    })
    .from(problems)
    .innerJoin(topics, eq(problems.topicId, topics.id))
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .where(and(isNull(progress.problemId), inProblemList(list)))
    .orderBy(asc(topics.sortOrder), asc(problems.orderInTopic))
    .limit(newTarget);

  const dueCount = await getDueProblemCount(today);

  return {
    reviews: reviewRows.map((r) => ({ ...r, nextReviewDate: r.nextReviewDate ?? null })),
    newProblems: newRows.map((r) => ({
      ...r,
      nextReviewDate: null,
      successStreak: r.successStreak ?? 0,
    })),
    dueCount,
  };
}

export async function getAnalyticsRows(list?: ProblemListFilter, track?: 'dsa' | 'design'): Promise<AnalyticsRow[]> {
  return db
    .select({
      problemId: attempts.problemId,
      studyDate: attempts.studyDate,
      outcome: attempts.outcome,
      attemptedAt: attempts.attemptedAt,
      difficulty: problems.difficulty,
    })
    .from(attempts)
    .innerJoin(problems, eq(attempts.problemId, problems.id))
    .where(and(inProblemList(list), track ? eq(problems.track, track) : undefined))
    .orderBy(asc(attempts.problemId), asc(attempts.studyDate), asc(attempts.attemptedAt));
}

export async function getAnalyticsProblemProgress(list?: ProblemListFilter, track?: 'dsa' | 'design'): Promise<AnalyticsProblemProgress[]> {
  return db.select({ id: problems.id, slug: problems.slug, title: problems.title, difficulty: problems.difficulty, status: progress.status, independentlySolved: sql<boolean>`${progress.solvedAt} is not null`, nextReviewDate: progress.nextReviewDate })
    .from(problems).innerJoin(progress, eq(progress.problemId, problems.id))
    .where(and(inProblemList(list), track ? eq(problems.track, track) : undefined));
}

/** Canonical first-independent-solve dates, including restored progress without attempt history. */
export async function getAnalyticsSolvedRows(timezone: string, list?: ProblemListFilter, track?: 'dsa' | 'design'): Promise<SolvedHistoryRow[]> {
  return db.select({ problemId: problems.id, difficulty: problems.difficulty, studyDate: sql<DateStr>`to_char(timezone(${timezone}, ${progress.solvedAt}), 'YYYY-MM-DD')` })
    .from(progress).innerJoin(problems, eq(progress.problemId, problems.id))
    .where(and(isNotNull(progress.solvedAt), inProblemList(list), track ? eq(problems.track, track) : undefined));
}

export async function getPatternMasteryRows(list?: ProblemListFilter, track?: 'dsa' | 'design'): Promise<PatternMasteryRow[]> {
  const rows = await db
    .select({
      patternTags: problems.patternTags,
      status: progress.status,
      successStreak: progress.successStreak,
    })
    .from(problems)
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .where(and(inProblemList(list), track ? eq(problems.track, track) : undefined));

  return rows.map((r) => ({
    patternTags: r.patternTags,
    status: r.status ?? 'not_started',
    successStreak: r.successStreak ?? 0,
  }));
}

/** Random practice over already-touched problems, ignoring due dates. */
export async function getRandomQueue(count: number): Promise<QueueProblem[]> {
  const rows = await db
    .select({
      problemId: problems.id,
      slug: problems.slug,
      title: problems.title,
      difficulty: problems.difficulty,
      topicSlug: topics.slug,
      topicName: topics.name,
      leetcodeUrl: problems.leetcodeUrl,
      neetcodeUrl: problems.neetcodeUrl,
      isPremium: problems.isPremium,
      patternTags: problems.patternTags,
      nextReviewDate: progress.nextReviewDate,
      successStreak: progress.successStreak,
    })
    .from(problems)
    .innerJoin(topics, eq(problems.topicId, topics.id))
    .innerJoin(progress, eq(progress.problemId, problems.id))
    .orderBy(sql`random()`)
    .limit(count);

  return rows.map((r) => ({ ...r, nextReviewDate: r.nextReviewDate ?? null }));
}

export async function getExportPayload(options?: { includeStudyPdfs: boolean; recordingIndex?: Map<number, number> }): Promise<ExportPayload> {
  const insights = await exportInsightsByAttempt();
  const [settingsRow] = await db.select().from(settings).where(eq(settings.id, 1));
  const progressRows = await db
    .select({
      slug: problems.slug,
      status: progress.status,
      nextReviewDate: progress.nextReviewDate,
      successStreak: progress.successStreak,
      totalAttempts: progress.totalAttempts,
      lastOutcome: progress.lastOutcome,
      solvedAt: progress.solvedAt,
      firstAttemptAt: progress.firstAttemptAt,
      lastAttemptAt: progress.lastAttemptAt,
      easeFactor: progress.easeFactor,
      intervalDays: progress.intervalDays,
      repetitions: progress.repetitions,
      keyInsight: progress.keyInsight,
      commonMistake: progress.commonMistake,
      notes: progress.notes, notesFormat: progress.notesFormat,
    })
    .from(progress)
    .innerJoin(problems, eq(progress.problemId, problems.id))
    .orderBy(asc(problems.slug));

  const attemptRows = await db
    .select({
      id: attempts.id,
      slug: problems.slug,
      attemptedAt: attempts.attemptedAt,
      studyDate: attempts.studyDate,
      outcome: attempts.outcome,
      durationSeconds: attempts.durationSeconds,
      notes: attempts.notes,
      code: attempts.code,
      scene: attempts.scene,
      designReview: attempts.designReview,
    })
    .from(attempts)
    .innerJoin(problems, eq(attempts.problemId, problems.id))
    .orderBy(asc(problems.slug), asc(attempts.attemptedAt), asc(attempts.id));

  const recordingRows = await db
    .select({
      id: attemptRecordings.id,
      fileName: attemptRecordings.fileName,
      attemptId: attemptRecordings.attemptId,
      mimeType: attemptRecordings.mimeType,
      durationSeconds: attemptRecordings.durationSeconds,
      bytes: attemptRecordings.bytes,
    })
    .from(attemptRecordings);

  const recordingByAttempt = new Map(
    recordingRows
      .filter((row): row is typeof row & { attemptId: number } => row.attemptId !== null)
      .map((row) => [row.attemptId, row]),
  );

  const boardRows = await db
    .select({
      slug: problems.slug,
      scene: designBoards.scene,
      updatedAt: designBoards.updatedAt,
    })
    .from(designBoards)
    .innerJoin(problems, eq(designBoards.problemId, problems.id))
    .orderBy(asc(problems.slug));

  const journalEntryRows = await db
    .select({
      id: journalEntries.id,
      entryDate: journalEntries.entryDate,
      title: journalEntries.title,
      tags: journalEntries.tags, pinned: journalEntries.pinned, deletedAt: journalEntries.deletedAt,
      blocks: journalEntries.blocks,
      createdAt: journalEntries.createdAt,
      updatedAt: journalEntries.updatedAt,
    })
    .from(journalEntries)
    .orderBy(asc(journalEntries.entryDate), asc(journalEntries.id));

  const solutionRows = await db.select({ problemSlug: problems.slug, blocks: problemSolutionNotes.blocks, updatedAt: problemSolutionNotes.updatedAt })
    .from(problemSolutionNotes).innerJoin(problems, eq(problemSolutionNotes.problemId, problems.id)).orderBy(asc(problems.slug));

  const journalAssetRows = await db
    .select({ id: journalAssets.id, mimeType: journalAssets.mimeType, bytes: journalAssets.bytes })
    .from(journalAssets)
    .orderBy(asc(journalAssets.id));

  const [knowledgeNoteRows, knowledgeFolderRows, notePinRows] = await Promise.all([db.select().from(knowledgeNotes).orderBy(asc(knowledgeNotes.id)), db.select().from(knowledgeFolders).orderBy(asc(knowledgeFolders.path)), db.select().from(knowledgeNotePins)]);
  const pinnedNotes = new Set(notePinRows.map((row) => row.noteId));

  const s = settingsRow ?? {
    timezone: 'America/Los_Angeles',
    dailyNewTarget: 2,
    dailyReviewCap: 20,
    theme: 'dark',
    scheduler: 'ladder',
  };

  return {
    planning: (await db.select().from(planningBoards).where(eq(planningBoards.id, 1)))[0]?.data ?? emptyPlanningBoard(),
    focus: { preferences: (await db.select().from(focusPreferences).where(eq(focusPreferences.id, 1)))[0]?.data ?? DEFAULT_FOCUS_GOAL, days: (await db.select().from(focusWorkdays).orderBy(asc(focusWorkdays.date))).map(row => row.data) },
    recall: await exportRecall(),
    mistakes: await exportMistakes(attemptRows.map((row) => row.id)),
    behavioral: await exportBehavioral(),
    study: await exportStudy(options?.includeStudyPdfs ?? true),
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      timezone: s.timezone,
      dailyNewTarget: s.dailyNewTarget,
      dailyReviewCap: s.dailyReviewCap,
      theme: s.theme,
      scheduler: s.scheduler === 'sm2' ? 'sm2' : 'ladder',
    },
    progress: progressRows.map((r) => ({
      problemSlug: r.slug,
      status: r.status as ExportProgressRow['status'],
      nextReviewDate: r.nextReviewDate ?? null,
      successStreak: r.successStreak,
      totalAttempts: r.totalAttempts,
      lastOutcome: r.lastOutcome ?? null,
      solvedAt: r.solvedAt?.toISOString() ?? null,
      firstAttemptAt: r.firstAttemptAt?.toISOString() ?? null,
      lastAttemptAt: r.lastAttemptAt?.toISOString() ?? null,
      keyInsight: r.keyInsight ?? null,
      commonMistake: r.commonMistake ?? null,
      notes: r.notes ?? null, notesFormat: r.notesFormat ?? 'plain',
      easeFactor: r.easeFactor,
      intervalDays: r.intervalDays,
      repetitions: r.repetitions,
    })),
    attempts: attemptRows.map((r, index) => {
      const recording = recordingByAttempt.get(r.id);
      if (recording?.fileName) options?.recordingIndex?.set(index, recording.id);
      const audio: ExportAttemptAudio | null =
        recording?.bytes
          ? {
              mimeType: recording.mimeType,
              durationSeconds: recording.durationSeconds,
              bytes: Buffer.from(recording.bytes).toString('base64'),
            }
          : null;
      return {
        problemSlug: r.slug,
        attemptedAt: r.attemptedAt.toISOString(),
        studyDate: r.studyDate,
        outcome: r.outcome,
        durationSeconds: r.durationSeconds ?? null,
        notes: r.notes ?? null,
        code: r.code ?? null,
        scene: (r.scene as Record<string, unknown> | null) ?? null,
        designReview: r.designReview ?? null,
        insights: insights.get(r.id) ?? [],
        audio,
      };
    }),
    designBoards: boardRows.map((r) => ({
      problemSlug: r.slug,
      scene: r.scene as Record<string, unknown>,
      updatedAt: r.updatedAt.toISOString(),
    })),
    journalEntries: journalEntryRows.map((r) => ({
      id: r.id,
      entryDate: r.entryDate,
      title: r.title ?? null,
      tags: r.tags, pinned: r.pinned, deletedAt: r.deletedAt?.toISOString() ?? null,
      blocks: r.blocks,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
    solutionNotes: solutionRows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })),
    knowledgeNotes: knowledgeNoteRows.map((row) => ({ ...row, pinned: pinnedNotes.has(row.id), deletedAt: row.deletedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() })),
    knowledgeFolders: knowledgeFolderRows.map((row) => row.path),
    journalAssets: Object.fromEntries(
      journalAssetRows.map((r) => [
        String(r.id),
        { mimeType: r.mimeType, bytes: Buffer.from(r.bytes).toString('base64') },
      ]),
    ),
  };
}

export interface ImportResult {
  recordings?: number;
  warnings?: string[];
  studyResources?: number;
  progress: number;
  attempts: number;
  /** Undefined when the backup has no designBoards field (existing boards untouched). */
  boards?: number;
  /** Undefined when the backup has no journalEntries field (existing entries untouched). */
  journalEntries?: number;
  solutionNotes?: number;
  knowledgeNotes?: number;
  skippedSlugs: string[];
}

export async function applyImportPayload(payload: ExportPayload, studyPdfSources?: StudyPdfSources, workspace?: { recordings: RecordingSources; workingCode: WorkingCode[] }): Promise<ImportResult> {
  const media = await prepareRecordingRestore(workspace?.recordings);
  let staged: Awaited<ReturnType<typeof prepareStudyRestore>> | null;
  try { staged = payload.study ? await prepareStudyRestore(payload.study, studyPdfSources) : null; }
  catch (error) { await deleteRecordingFiles(media.files); throw error; }
  const imported = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(847216392)`);
    const problemRows = await tx.select({ id: problems.id, slug: problems.slug }).from(problems);
    const idBySlug = new Map(problemRows.map((r) => [r.slug, r.id]));

    const removedFiles = (
      await tx
        .select({ fileName: attemptRecordings.fileName })
        .from(attemptRecordings)
        .where(isNotNull(attemptRecordings.fileName))
    ).flatMap((row) => row.fileName ?? []);

    await tx.delete(attemptRecordings);
    await tx.delete(attempts);
    await tx.delete(progress);

    const skipped = new Set<string>();
    const progressValues = [];
    for (const row of payload.progress) {
      const problemId = idBySlug.get(row.problemSlug);
      if (!problemId) {
        skipped.add(row.problemSlug);
        continue;
      }
      progressValues.push({
        problemId,
        // Backups made before mastery required an independent solve can still claim it.
        status: row.status === 'mastered' && !row.solvedAt ? 'attempted' : row.status,
        nextReviewDate: row.nextReviewDate,
        successStreak: row.successStreak,
        totalAttempts: row.totalAttempts,
        lastOutcome: row.lastOutcome,
        solvedAt: row.solvedAt ? new Date(row.solvedAt) : null,
        firstAttemptAt: row.firstAttemptAt ? new Date(row.firstAttemptAt) : null,
        lastAttemptAt: row.lastAttemptAt ? new Date(row.lastAttemptAt) : null,
        keyInsight: row.keyInsight,
        commonMistake: row.commonMistake,
        notes: row.notes, notesFormat: row.notesFormat ?? 'plain',
        easeFactor: row.easeFactor ?? 2.5,
        intervalDays: row.intervalDays ?? 0,
        repetitions: row.repetitions ?? 0,
      });
    }

    const restoredAttemptIds = new Map<number, number>();
    const attemptValues: {
      backupIndex: number;
      values: typeof attempts.$inferInsert;
      audio?: ExportAttemptAudio | null;
      insights?: InsightBackup[];
    }[] = [];
    for (const [backupIndex, row] of payload.attempts.entries()) {
      const problemId = idBySlug.get(row.problemSlug);
      if (!problemId) {
        skipped.add(row.problemSlug);
        continue;
      }
      attemptValues.push({
        backupIndex,
        values: {
          problemId,
          attemptedAt: new Date(row.attemptedAt),
          studyDate: row.studyDate,
          outcome: row.outcome,
          durationSeconds: row.durationSeconds,
          notes: row.notes,
          code: row.code ?? null,
          scene: row.scene ?? null,
          designReview: row.designReview ?? null,
        },
        audio: row.audio ?? null,
        insights: row.insights,
      });
    }

    const CHUNK = 500;
    for (let i = 0; i < progressValues.length; i += CHUNK) {
      await tx.insert(progress).values(progressValues.slice(i, i + CHUNK));
    }
    for (const entry of attemptValues) {
      const [inserted] = await tx
        .insert(attempts)
        .values(entry.values)
        .returning({ id: attempts.id });
      restoredAttemptIds.set(entry.backupIndex, inserted.id);
      if (entry.insights?.length) await restoreAttemptInsights(tx, inserted.id, entry.insights);
      if (entry.audio) {
        await tx.insert(attemptRecordings).values({
          problemId: entry.values.problemId,
          attemptId: inserted.id,
          mimeType: entry.audio.mimeType,
          durationSeconds: entry.audio.durationSeconds,
          bytes: Buffer.from(entry.audio.bytes, 'base64'),
        });
      } else if (media.coding.has(entry.backupIndex)) {
        const recording = media.coding.get(entry.backupIndex)!;
        await tx.insert(attemptRecordings).values({ problemId: entry.values.problemId, attemptId: inserted.id,
          fileName: recording.fileName, mimeType: recording.mimeType, durationSeconds: recording.durationSeconds, byteSize: recording.byteSize });
      }
    }
    if (workspace) {
      await tx.delete(problemCode);
      for (const code of workspace.workingCode) {
        const problemId = idBySlug.get(code.problemSlug);
        if (problemId) await tx.insert(problemCode).values({ problemId, code: code.code, updatedAt: new Date(code.updatedAt) });
        else skipped.add(code.problemSlug);
      }
    }

    let boards = 0;
    if (payload.designBoards !== undefined) {
      await tx.delete(designBoards);
      for (const row of payload.designBoards) {
        const problemId = idBySlug.get(row.problemSlug);
        if (!problemId) {
          skipped.add(row.problemSlug);
          continue;
        }
        await tx
          .insert(designBoards)
          .values({ problemId, scene: row.scene, updatedAt: new Date(row.updatedAt) })
          .onConflictDoUpdate({
            target: designBoards.problemId,
            set: { scene: row.scene, updatedAt: new Date(row.updatedAt) },
          });
        boards++;
      }
    }

    const assetIdMap = new Map<number, number>();
    let removedStudyFiles: string[] = [];
    let journalCount = 0;
    let solutionCount = 0;
    if (payload.journalEntries !== undefined || payload.solutionNotes !== undefined || payload.knowledgeNotes !== undefined || payload.study !== undefined || payload.recall !== undefined) {
      if (payload.journalEntries !== undefined) await tx.delete(journalEntries);
      if (payload.solutionNotes !== undefined) await tx.delete(problemSolutionNotes);
      if (payload.knowledgeNotes !== undefined) await tx.delete(knowledgeNotes);
      // Keep assets belonging to documents omitted by an older backup.
      // Imported image references are remapped to an identical stored image, or a newly allocated ID.
      const imported = Object.entries(payload.journalAssets ?? {});
      const stored = new Map((imported.length ? await tx
        .select({ id: journalAssets.id, mimeType: journalAssets.mimeType, hash: sql<string>`encode(sha256(${journalAssets.bytes}), 'hex')` })
        .from(journalAssets) : []).map((row) => [`${row.mimeType}:${row.hash}`, row.id]));
      for (const [oldId, asset] of imported) {
        const bytes = Buffer.from(asset.bytes, 'base64');
        const key = `${asset.mimeType}:${createHash('sha256').update(bytes).digest('hex')}`;
        const existing = stored.get(key);
        // Restart the upload grace period so a concurrent cleanup keeps the image until this restore commits.
        let [row] = existing === undefined ? [] : await tx.update(journalAssets).set({ createdAt: sql`now()` })
          .where(eq(journalAssets.id, existing)).returning({ id: journalAssets.id });
        row ??= (await tx.insert(journalAssets).values({ mimeType: asset.mimeType, bytes }).returning({ id: journalAssets.id }))[0];
        stored.set(key, row.id);
        assetIdMap.set(Number(oldId), row.id);
      }
      for (const entry of payload.journalEntries ?? []) {
        const blocks = entry.blocks.map(block => remapNotebookAssets(block, assetIdMap));
        await tx.insert(journalEntries).values({
          ...(entry.id !== undefined ? { id: entry.id } : {}),
          entryDate: entry.entryDate,
          title: entry.title,
          tags: entry.tags ?? [], pinned: entry.pinned ?? false, deletedAt: entry.deletedAt ? new Date(entry.deletedAt) : null,
          blocks,
          createdAt: new Date(entry.createdAt),
          updatedAt: new Date(entry.updatedAt),
        });
        journalCount++;
      }
      for (const note of payload.solutionNotes ?? []) {
        const problemId = idBySlug.get(note.problemSlug);
        if (!problemId) { skipped.add(note.problemSlug); continue; }
        const blocks = note.blocks.map(block => remapNotebookAssets(block, assetIdMap));
        await tx.insert(problemSolutionNotes).values({ problemId, blocks, updatedAt: new Date(note.updatedAt) });
        solutionCount++;
      }
      for (const note of payload.knowledgeNotes ?? []) {
        const blocks = note.blocks.map(block => remapNotebookAssets(block, assetIdMap));
        const { pinned, deletedAt, ...metadata } = note;
        await tx.insert(knowledgeNotes).values({ ...metadata, deletedAt: deletedAt ? new Date(deletedAt) : null, blocks, createdAt: new Date(note.createdAt), updatedAt: new Date(note.updatedAt) });
        if (pinned) await tx.insert(knowledgeNotePins).values({ noteId: note.id });
      }
      if (payload.journalEntries !== undefined) await tx.execute(sql`select setval(pg_get_serial_sequence('journal_entries', 'id'), coalesce((select max(id) from journal_entries), 1), exists(select 1 from journal_entries))`);
    }
    if (payload.mistakes !== undefined) await restoreMistakes(tx, payload.mistakes, idBySlug, restoredAttemptIds);
    if (staged) removedStudyFiles = await restoreStudy(tx, staged, assetIdMap);
    if (payload.planning !== undefined) {
      await tx.execute(sql`select pg_advisory_xact_lock(18374629)`);
      await tx.insert(planningBoards).values({ id: 1, data: payload.planning }).onConflictDoUpdate({ target: planningBoards.id, set: { data: payload.planning } });
    }
    if (payload.focus !== undefined) {
      await tx.execute(sql`select pg_advisory_xact_lock(18374629)`);
      await tx.delete(focusWorkdays);
      await tx.delete(focusPreferences);
      await tx.insert(focusPreferences).values({ id: 1, data: payload.focus.preferences });
      for (const day of payload.focus.days) await tx.insert(focusWorkdays).values({ date: day.date, closed: Boolean(day.finishedAt), data: day });
    }
    if (payload.recall !== undefined) await restoreRecall(tx, payload.recall, assetIdMap);
    if (payload.behavioral) removedFiles.push(...await restoreBehavioral(tx, payload.behavioral, assetIdMap, media.behavioral));
    if (payload.knowledgeFolders !== undefined) {
      await tx.delete(knowledgeFolders);
      for (const path of payload.knowledgeFolders) await tx.insert(knowledgeFolders).values({ path }).onConflictDoNothing();
    }
    for (const note of payload.knowledgeNotes ?? []) if (note.folder && !note.deletedAt) await tx.insert(knowledgeFolders).values({ path: note.folder }).onConflictDoNothing();

    await tx
      .insert(settings)
      .values({ id: 1, ...payload.settings })
      .onConflictDoUpdate({ target: settings.id, set: { ...payload.settings } });

    return {
      result: {
        ...(workspace ? { recordings: media.behavioral.size + [...media.coding.keys()].filter((index) => idBySlug.has(payload.attempts[index]?.problemSlug)).length } : {}),
        ...(payload.study ? { studyResources: payload.study.resources.length } : {}),
        progress: progressValues.length,
        attempts: attemptValues.length,
        ...(payload.designBoards !== undefined ? { boards } : {}),
        ...(payload.journalEntries !== undefined ? { journalEntries: journalCount } : {}),
        ...(payload.solutionNotes !== undefined ? { solutionNotes: solutionCount } : {}),
        ...(payload.knowledgeNotes !== undefined ? { knowledgeNotes: payload.knowledgeNotes.length } : {}),
        skippedSlugs: [...skipped],
      } satisfies ImportResult,
      removedFiles, removedStudyFiles,
    };
  }).catch(async (error) => { await deleteRecordingFiles(media.files); if (staged) await Promise.all(staged.stagedFiles.map((file) => deleteStudyFile(file))); throw error; });

  try {
    await deleteRecordingFiles(imported.removedFiles);
    await deleteRecordingFiles([...media.coding].filter(([index]) => !payload.attempts[index] || imported.result.skippedSlugs.includes(payload.attempts[index].problemSlug)).map(([, row]) => row.fileName));
    await Promise.all(imported.removedStudyFiles.map((file) => deleteStudyFile(file)));
  } catch (error) {
    console.error('Could not remove old recording files after import', error);
  }
  const warnings: string[] = [];
  try { await flushKnowledgeIndex(); }
  catch { warnings.push('Data was restored, but the note search/link index could not refresh. Reopen the app to retry.'); }
  return { ...imported.result, ...(warnings.length ? { warnings } : {}) };
}

export interface DashboardSummary {
  totalProblems: number;
  difficultyTotals: { easy: number; medium: number; hard: number };
  solved: { easy: number; medium: number; hard: number; total: number };
  byStatus: { attempted: number; solved: number; mastered: number };
  dueToday: number;
  overdue: number;
  totalAttempts: number;
  currentStreak: number;
  bestStreak: number;
}

export async function getDashboardSummary(today: DateStr, list?: ProblemListFilter, track?: 'dsa' | 'design'): Promise<DashboardSummary> {
  const scope = and(inProblemList(list), track ? eq(problems.track, track) : undefined);
  const [diffCounts] = await db
    .select({
      easy: sql<number>`count(case when ${problems.difficulty} = 'easy' and ${progress.solvedAt} is not null then 1 end)::int`,
      medium: sql<number>`count(case when ${problems.difficulty} = 'medium' and ${progress.solvedAt} is not null then 1 end)::int`,
      hard: sql<number>`count(case when ${problems.difficulty} = 'hard' and ${progress.solvedAt} is not null then 1 end)::int`,
      totalEasy: sql<number>`count(case when ${problems.difficulty} = 'easy' then 1 end)::int`,
      totalMedium: sql<number>`count(case when ${problems.difficulty} = 'medium' then 1 end)::int`,
      totalHard: sql<number>`count(case when ${problems.difficulty} = 'hard' then 1 end)::int`,
      totalProblems: count(problems.id),
    })
    .from(problems)
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .where(scope);

  const [statusCounts] = await db
    .select({
      attempted: sql<number>`count(case when ${progress.status} = 'attempted' then 1 end)::int`,
      solved: sql<number>`count(case when ${progress.status} = 'solved' then 1 end)::int`,
      mastered: sql<number>`count(case when ${progress.status} = 'mastered' then 1 end)::int`,
      dueToday: sql<number>`count(case when ${progress.nextReviewDate} <= ${today}::date then 1 end)::int`,
      overdue: sql<number>`count(case when ${progress.nextReviewDate} < ${today}::date then 1 end)::int`,
    })
    .from(problems).leftJoin(progress, eq(progress.problemId, problems.id)).where(scope);

  const dateRows = await db.selectDistinct({ d: attempts.studyDate }).from(attempts);
  const streaks = computeStreaks(
    dateRows.map((r) => r.d),
    today,
  );

  const [attemptCount] = await db.select({ n: count() }).from(attempts);

  return {
    totalProblems: Number(diffCounts.totalProblems),
    difficultyTotals: { easy: diffCounts.totalEasy, medium: diffCounts.totalMedium, hard: diffCounts.totalHard },
    solved: {
      easy: diffCounts.easy,
      medium: diffCounts.medium,
      hard: diffCounts.hard,
      total: diffCounts.easy + diffCounts.medium + diffCounts.hard,
    },
    byStatus: statusCounts,
    dueToday: statusCounts.dueToday,
    overdue: statusCounts.overdue,
    totalAttempts: Number(attemptCount.n),
    currentStreak: streaks.current,
    bestStreak: streaks.best,
  };
}

export interface AttemptTimelineEntry {
  id: number;
  attemptedAt: Date;
  studyDate: DateStr;
  outcome: Outcome;
  durationSeconds: number | null;
  notes: string | null;
  notesFormat?: 'plain' | 'markdown' | null;
  hasScene: boolean;
  hasCode: boolean;
  recordingId: number | null;
  recordingDurationSeconds: number | null;
  recordingMimeType: string | null;
  designReview: DesignReview | null;
}

export interface ProblemDetail extends ProblemListItem {
  topicId: number;
  interviewPrompts: string[];
  description: string | null;
  referenceImages: DesignReferenceImage[];
  boardScene: unknown | null;
  boardVersion?: string;
  history: AttemptTimelineEntry[];
}

export async function getProblemDetail(slug: string): Promise<ProblemDetail | null> {
  const [row] = await db
    .select({
      ...problemSelection,
      topicId: problems.topicId,
      interviewPrompts: problems.interviewPrompts,
      description: problems.description,
      referenceImages: problems.referenceImages,
    })
    .from(problems)
    .innerJoin(topics, eq(problems.topicId, topics.id))
    .leftJoin(progress, eq(progress.problemId, problems.id))
    .where(eq(problems.slug, slug));

  if (!row) return null;

  const [history, boardRow] = await Promise.all([
    db
      .select({
        id: attempts.id,
        attemptedAt: attempts.attemptedAt,
        studyDate: attempts.studyDate,
        outcome: attempts.outcome,
        durationSeconds: attempts.durationSeconds,
        notes: attempts.notes,
        hasScene: sql<boolean>`${attempts.scene} is not null`,
        hasCode: sql<boolean>`${attempts.code} is not null`,
        recordingId: attemptRecordings.id,
        recordingDurationSeconds: attemptRecordings.durationSeconds,
        recordingMimeType: attemptRecordings.mimeType,
        designReview: attempts.designReview,
      })
      .from(attempts)
      .leftJoin(attemptRecordings, eq(attemptRecordings.attemptId, attempts.id))
      .where(eq(attempts.problemId, row.id))
      .orderBy(desc(attempts.attemptedAt))
      .limit(50),
    db
      .select({ scene: designBoards.scene, version: designBoardVersion })
      .from(designBoards)
      .where(eq(designBoards.problemId, row.id)),
  ]);

  return {
    ...mapProblemRow(row),
    topicId: row.topicId,
    interviewPrompts: row.interviewPrompts,
    description: row.description,
    referenceImages: row.referenceImages,
    boardScene: boardRow[0]?.scene ?? null,
    boardVersion: boardRow[0]?.version ?? 'absent',
    history,
  };
}

export const designBoardVersion = sql<string>`md5(jsonb_build_array(${designBoards.scene}, extract(epoch from ${designBoards.updatedAt}))::text)`;
export async function getDesignBoard(problemId: number) {
  const [row] = await db.select({ scene: designBoards.scene, version: designBoardVersion }).from(designBoards).where(eq(designBoards.problemId, problemId));
  return row ?? { scene: null, version: 'absent' };
}
/** An absent board can only be inserted once; existing boards update atomically against their version. */
export async function saveDesignBoardVersioned(problemId: number, scene: unknown, version: string): Promise<string | null> {
  const rows = version === 'absent'
    ? await db.insert(designBoards).values({ problemId, scene }).onConflictDoNothing().returning({ version: designBoardVersion })
    : await db.update(designBoards).set({ scene, updatedAt: new Date() }).where(and(eq(designBoards.problemId, problemId), eq(designBoardVersion, version))).returning({ version: designBoardVersion });
  return rows[0]?.version ?? null;
}

export async function saveDesignBoard(problemId: number, scene: unknown): Promise<void> {
  await db
    .insert(designBoards)
    .values({ problemId, scene })
    .onConflictDoUpdate({
      target: designBoards.problemId,
      set: { scene, updatedAt: new Date() },
    });
}

/** The problem's saved board scene, or null when there is no board / it is empty. */
export async function snapshotBoardForAttempt(problemId: number): Promise<unknown | null> {
  const [row] = await db
    .select({ scene: designBoards.scene })
    .from(designBoards)
    .where(eq(designBoards.problemId, problemId));
  return sceneHasElements(row?.scene) ? row.scene : null;
}

/** The sketch snapshot attached to a single attempt, or null when it has none. */
export async function getAttemptScene(attemptId: number): Promise<unknown | null> {
  const [row] = await db
    .select({ scene: attempts.scene })
    .from(attempts)
    .where(eq(attempts.id, attemptId));
  return sceneHasElements(row?.scene) ? row.scene : null;
}

/** The Python solution snapshot attached to a single attempt, or null when it has none. */
export async function getAttemptCode(attemptId: number): Promise<string | null> {
  const [row] = await db
    .select({ code: attempts.code })
    .from(attempts)
    .where(eq(attempts.id, attemptId));
  const code = row?.code ?? null;
  return code && code.trim() ? code : null;
}

export interface AttemptRecordingData {
  mimeType: string;
  durationSeconds: number;
  fileName: string | null;
  byteSize: number | null;
  bytes: Buffer | null;
}

/** Legacy audio recording stored inline in Postgres. */
export async function createAttemptRecording(input: {
  problemId: number;
  mimeType: string;
  durationSeconds: number;
  bytes: Buffer;
}): Promise<number> {
  const [row] = await db
    .insert(attemptRecordings)
    .values(input)
    .returning({ id: attemptRecordings.id });
  return row.id;
}

/** File-backed video recording metadata. */
export async function createStoredAttemptRecording(input: {
  problemId: number;
  mimeType: string;
  durationSeconds: number;
  fileName: string;
  byteSize: number;
}): Promise<number> {
  const [row] = await db
    .insert(attemptRecordings)
    .values(input)
    .returning({ id: attemptRecordings.id });
  return row.id;
}

/** Fetch a recording's metadata and inline bytes (legacy audio only). */
export async function getAttemptRecording(id: number): Promise<AttemptRecordingData | null> {
  const [row] = await db
    .select({
      mimeType: attemptRecordings.mimeType,
      durationSeconds: attemptRecordings.durationSeconds,
      fileName: attemptRecordings.fileName,
      byteSize: attemptRecordings.byteSize,
      bytes: attemptRecordings.bytes,
    })
    .from(attemptRecordings)
    .where(eq(attemptRecordings.id, id));
  return row ?? null;
}

/** Delete a recording only while it is still unattached (used when re-recording/discarding). */
export async function deleteAttemptRecordingDraft(
  id: number,
): Promise<{ id: number; fileName: string | null } | null> {
  const [row] = await db
    .delete(attemptRecordings)
    .where(and(eq(attemptRecordings.id, id), isNull(attemptRecordings.attemptId)))
    .returning({ id: attemptRecordings.id, fileName: attemptRecordings.fileName });
  return row ?? null;
}

/** Remove old unattached recordings for a problem, e.g. after a browser crash before logging. */
export async function deleteStaleAttemptRecordingDrafts(
  problemId: number,
  olderThanMs = 7 * 24 * 60 * 60 * 1000,
): Promise<{ count: number; fileNames: string[] }> {
  const cutoff = new Date(Date.now() - olderThanMs);
  const rows = await db
    .delete(attemptRecordings)
    .where(
      and(
        eq(attemptRecordings.problemId, problemId),
        isNull(attemptRecordings.attemptId),
        lt(attemptRecordings.createdAt, cutoff),
      ),
    )
    .returning({ id: attemptRecordings.id, fileName: attemptRecordings.fileName });
  return {
    count: rows.length,
    fileNames: rows.flatMap((row) => row.fileName ?? []),
  };
}

export interface CachedDescription {
  html: string;
  python3: string | null;
  fetchedAt: string;
}

export async function getProblemDescription(problemId: number): Promise<CachedDescription | null> {
  const rows = await db
    .select({
      html: problemDescriptions.html,
      python3: problemDescriptions.python3,
      fetchedAt: problemDescriptions.fetchedAt,
    })
    .from(problemDescriptions)
    .where(eq(problemDescriptions.problemId, problemId))
    .limit(1);
  const row = rows[0];
  return row
    ? { html: row.html, python3: row.python3, fetchedAt: row.fetchedAt.toISOString() }
    : null;
}

export async function saveProblemDescription(
  problemId: number,
  html: string,
  python3: string | null,
): Promise<void> {
  await db
    .insert(problemDescriptions)
    .values({ problemId, html, python3 })
    .onConflictDoUpdate({
      target: problemDescriptions.problemId,
      set: { html, python3, fetchedAt: new Date() },
    });
}

export async function getSolutionNotes(problemId: number): Promise<JournalBlock[]> {
  const [row] = await db.select().from(problemSolutionNotes).where(eq(problemSolutionNotes.problemId, problemId));
  return row?.blocks ?? [];
}

export async function saveSolutionNotes(problemId: number, blocks: JournalBlock[]): Promise<void> {
  blocks = await canonicalizeDocumentBlocks(blocks);
  await db.insert(problemSolutionNotes).values({ problemId, blocks }).onConflictDoUpdate({
    target: problemSolutionNotes.problemId, set: { blocks, updatedAt: new Date() },
  });
  await flushKnowledgeIndex();
}

export async function getProblemCode(problemId: number): Promise<string | null> {
  const rows = await db
    .select({ code: problemCode.code })
    .from(problemCode)
    .where(eq(problemCode.problemId, problemId))
    .limit(1);
  return rows[0]?.code ?? null;
}

export async function saveProblemCode(problemId: number, code: string): Promise<void> {
  await db
    .insert(problemCode)
    .values({ problemId, code })
    .onConflictDoUpdate({
      target: problemCode.problemId,
      set: { code, updatedAt: new Date() },
    });
}

export async function getProblemLeetcodeUrl(problemId: number): Promise<string | null> {
  const rows = await db
    .select({ leetcodeUrl: problems.leetcodeUrl })
    .from(problems)
    .where(eq(problems.id, problemId))
    .limit(1);
  return rows[0]?.leetcodeUrl ?? null;
}

export interface JournalEntryListItem {
  id: number;
  entryDate: string;
  title: string | null;
  tags: string[];
  pinned: boolean;
  preview: string;
  blockCount: number;
  updatedAt: string;
}

/** Select lightweight summaries; drawing files and image bytes never leave PostgreSQL here. */
export async function listJournalEntries(id?: number): Promise<JournalEntryListItem[]> {
  const rows = await db.select({
    id: journalEntries.id, entryDate: journalEntries.entryDate, title: journalEntries.title,
    tags: journalEntries.tags, pinned: journalEntries.pinned, updatedAt: journalEntries.updatedAt,
    blockCount: sql<number>`jsonb_array_length(${journalEntries.blocks})`,
    firstType: sql<string | null>`${journalEntries.blocks}->0->>'type'`,
    firstTitle: sql<string | null>`left(${journalEntries.blocks}->0->>'title', 120)`,
    text: sql<string | null>`(select left(regexp_replace(b->>'text', '[[:space:]]+', ' ', 'g'), 1024)
      from jsonb_array_elements(${journalEntries.blocks}) b
      where b->>'type' = 'text' and length(trim(b->>'text')) > 0 limit 1)`,
  }).from(journalEntries).where(and(isNull(journalEntries.deletedAt), id === undefined ? undefined : eq(journalEntries.id, id))).orderBy(desc(journalEntries.entryDate), desc(journalEntries.id));
  const labels: Record<string, string> = { board: 'Drawing', image: 'Image', embed: 'Embedded video', code: 'Code snippet', problem: 'Linked problem' };
  return rows.map(({ text, firstType, firstTitle, ...row }) => ({ ...row,
    preview: text ? journalPreviewText(text) : firstTitle?.trim() || labels[firstType ?? ''] || '',
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/** Includes organization and link rewrites, even when updated_at is unchanged. */
export const journalEntryVersion = sql<string>`md5(jsonb_build_array(${journalEntries.entryDate}, ${journalEntries.title}, ${journalEntries.tags}, ${journalEntries.pinned}, ${journalEntries.blocks}, ${journalEntries.deletedAt}, extract(epoch from ${journalEntries.updatedAt}))::text)`;

export interface JournalEntry {
  id: number;
  entryDate: string;
  title: string | null;
  tags: string[];
  pinned: boolean;
  blocks: JournalBlock[];
  updatedAt: string;
  version?: string;
}

export async function getJournalEntry(id: number): Promise<JournalEntry | null> {
  const [row] = await db.select({ entry: journalEntries, version: journalEntryVersion }).from(journalEntries).where(and(eq(journalEntries.id, id), isNull(journalEntries.deletedAt)));
  if (!row) return null;
  const value = row.entry, validated = validateBlocks(value.blocks);
  return { id: value.id, entryDate: value.entryDate, title: value.title, tags: value.tags, pinned: value.pinned, blocks: validated.ok ? validated.blocks : [], updatedAt: value.updatedAt.toISOString(), version: row.version };
}

/** Organization is independent of the body autosave, so pin/tag edits cannot overwrite content. */
export async function organizeJournalEntry(id: number, input: { tags?: string[]; pinned?: boolean }): Promise<boolean> {
  const rows = await db.update(journalEntries).set({
    ...(input.tags !== undefined ? { tags: normalizeTags(input.tags) } : {}),
    ...(input.pinned !== undefined ? { pinned: input.pinned } : {}), updatedAt: new Date(),
  }).where(and(eq(journalEntries.id, id), isNull(journalEntries.deletedAt))).returning({ id: journalEntries.id });
  await flushKnowledgeIndex();
  return rows.length > 0;
}

export async function createJournalEntry(input: {
  entryDate: string;
  title?: string | null;
  blocks: JournalBlock[];
}): Promise<number> {
  const [row] = await db
    .insert(journalEntries)
    .values({
      entryDate: input.entryDate,
      title: input.title ?? null,
      blocks: input.blocks,
    })
    .returning({ id: journalEntries.id });
  await flushKnowledgeIndex();
  return row.id;
}

interface JournalSnapshot { title: string | null; blocks: JournalBlock[]; tags?: string[]; pinned?: boolean }
/** Body-only internal callers preserve organization; editors must use the versioned path. */
export async function saveJournalEntry(id: number, input: JournalSnapshot): Promise<boolean> {
  return (await writeJournalEntry(id, input)) !== null;
}
export async function saveJournalEntryVersioned(id: number, input: JournalSnapshot, version: string): Promise<string | null> {
  return writeJournalEntry(id, input, version);
}
async function writeJournalEntry(id: number, input: JournalSnapshot, version?: string): Promise<string | null> {
  input = { ...input, blocks: await canonicalizeDocumentBlocks(input.blocks) };
  const [existing] = await db.select({ blocks: journalEntries.blocks }).from(journalEntries).where(and(eq(journalEntries.id, id), isNull(journalEntries.deletedAt)));
  const rows = await db.update(journalEntries)
    .set({ title: input.title, blocks: input.blocks, ...(input.tags !== undefined ? { tags: normalizeTags(input.tags) } : {}), ...(input.pinned !== undefined ? { pinned: input.pinned } : {}), updatedAt: new Date() })
    .where(and(eq(journalEntries.id, id), isNull(journalEntries.deletedAt), version === undefined ? undefined : eq(journalEntryVersion, version)))
    .returning({ version: journalEntryVersion });
  if (!rows.length) return null;
  if (existing) {
    const before = notebookAssetIds(existing.blocks), after = notebookAssetIds(input.blocks);
    if ([...before].some((assetId) => !after.has(assetId))) await deleteOrphanJournalAssets();
  }
  await flushKnowledgeIndex();
  return rows[0].version;
}

/** Reserve an existing sequence value before copying; retrying a lost reservation only leaves a harmless gap. */
export async function reserveJournalDraftCopyId(): Promise<number> {
  const rows = await db.execute<{ id: number }>(sql`select nextval(pg_get_serial_sequence('journal_entries', 'id'))::int as id`);
  return rows[0].id;
}
export async function copyJournalDraft(id: number, input: { entryDate: string; title: string | null; tags: string[]; pinned: boolean; blocks: JournalBlock[] }): Promise<boolean> {
  const blocks = await canonicalizeDocumentBlocks(input.blocks);
  const values = { ...input, id, blocks, tags: normalizeTags(input.tags) };
  await db.insert(journalEntries).values(values).onConflictDoNothing();
  // SQL structural equality ignores JSON object key ordering and detects changed copies.
  const [existing] = await db.select({ id: journalEntries.id }).from(journalEntries).where(and(
    eq(journalEntries.id, id), isNull(journalEntries.deletedAt), eq(journalEntries.entryDate, values.entryDate),
    sql`${journalEntries.title} is not distinct from ${values.title}`,
    eq(journalEntries.pinned, values.pinned), eq(journalEntries.tags, values.tags), eq(journalEntries.blocks, values.blocks),
  ));
  if (!existing) return false;
  await flushKnowledgeIndex();
  return true;
}

export interface JournalEntryByDate {
  id: number;
  title: string | null;
  blocks: JournalBlock[];
}

/** The most recently created entry for a date (a day may hold several entries). */
export async function getJournalEntryByDate(entryDate: string): Promise<JournalEntryByDate | null> {
  const [row] = await db
    .select({ id: journalEntries.id, title: journalEntries.title, blocks: journalEntries.blocks })
    .from(journalEntries)
    .where(and(eq(journalEntries.entryDate, entryDate), isNull(journalEntries.deletedAt)))
    .orderBy(desc(journalEntries.createdAt), desc(journalEntries.id))
    .limit(1);
  if (!row) return null;
  const validated = validateBlocks(row.blocks);
  return { id: row.id, title: row.title, blocks: validated.ok ? validated.blocks : [] };
}

/** Append a text block to the date's latest entry, creating that entry when missing. */
export async function appendQuickJournalText(
  entryDate: string,
  text: string,
): Promise<{ id: number; created: boolean } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const target = await getJournalEntryByDate(entryDate);
    if (!target) {
      const id = await createJournalEntry({ entryDate, title: null, blocks: [newTextBlock(text)] });
      return { id, created: true };
    }
    const existing = await getJournalEntry(target.id);
    if (!existing) continue;
    const validated = validateBlocks([...existing.blocks, newTextBlock(text)]);
    if (!validated.ok) return null;
    if (await saveJournalEntryVersioned(existing.id, { title: existing.title, blocks: validated.blocks }, existing.version!)) return { id: existing.id, created: false };
  }
  return null;
}

export async function getTrashedJournalEntries() {
  const rows = await db.select({ id: journalEntries.id, title: journalEntries.title, entryDate: journalEntries.entryDate, tags: journalEntries.tags, pinned: journalEntries.pinned, deletedAt: journalEntries.deletedAt, blockCount: sql<number>`jsonb_array_length(${journalEntries.blocks})` })
    .from(journalEntries).where(isNotNull(journalEntries.deletedAt)).orderBy(desc(journalEntries.deletedAt), desc(journalEntries.id));
  return rows.map((row) => ({ ...row, deletedAt: row.deletedAt!.toISOString() }));
}
export async function trashJournalEntry(id: number, version: string): Promise<boolean> {
  const rows = await db.update(journalEntries).set({ deletedAt: new Date(), updatedAt: new Date() }).where(and(eq(journalEntries.id, id), isNull(journalEntries.deletedAt), eq(journalEntryVersion, version))).returning({ id: journalEntries.id });
  if (rows.length) await flushKnowledgeIndex();
  return rows.length > 0;
}
export async function restoreJournalEntry(id: number): Promise<boolean> {
  const rows = await db.update(journalEntries).set({ deletedAt: null, updatedAt: new Date() }).where(and(eq(journalEntries.id, id), isNotNull(journalEntries.deletedAt))).returning({ id: journalEntries.id });
  if (rows.length) await flushKnowledgeIndex();
  return rows.length > 0;
}
export async function permanentlyDeleteJournalEntry(id: number): Promise<boolean> {
  const rows = await db.delete(journalEntries).where(and(eq(journalEntries.id, id), isNotNull(journalEntries.deletedAt))).returning({ id: journalEntries.id });
  if (rows.length) { await flushKnowledgeIndex(); await deleteOrphanJournalAssets(); }
  return rows.length > 0;
}
/** Hard-delete helper for intentional internal cleanup; UI deletion goes through Trash. */

export async function deleteJournalEntry(id: number): Promise<void> {
  const rows = await db
    .delete(journalEntries)
    .where(eq(journalEntries.id, id))
    .returning({ id: journalEntries.id });
  if (rows.length > 0) await deleteOrphanJournalAssets();
  await flushKnowledgeIndex();
}


/**
 * Collect unreferenced images only after a 24-hour upload grace period.
 * Upload commits before the editor's debounced document save; another document's
 * cleanup must not delete the new asset during that gap. Use the database clock
 * for both created_at and eligibility. Referenced images never expire.
 */
export async function deleteOrphanJournalAssets(): Promise<number> {
  const result = (await db.execute(sql`
    delete from journal_assets
    where created_at < now() - interval '24 hours'
    and not exists (
      select 1
      from journal_entries
      cross join lateral jsonb_array_elements(journal_entries.blocks) as b
      where (b->>'type' = 'image' and (b->>'assetId')::int = journal_assets.id) or (b->>'type' = 'text' and b->>'text' ~ ('/api/assets/' || journal_assets.id::text || '([^0-9]|$)'))
    ) and not exists (
      select 1 from problem_solution_notes
      cross join lateral jsonb_array_elements(problem_solution_notes.blocks) as b
      where (b->>'type' = 'image' and (b->>'assetId')::int = journal_assets.id) or (b->>'type' = 'text' and b->>'text' ~ ('/api/assets/' || journal_assets.id::text || '([^0-9]|$)'))
    ) and not exists (
      select 1 from knowledge_notes
      cross join lateral jsonb_array_elements(knowledge_notes.blocks) as b
      where (b->>'type' = 'image' and (b->>'assetId')::int = journal_assets.id) or (b->>'type' = 'text' and b->>'text' ~ ('/api/assets/' || journal_assets.id::text || '([^0-9]|$)'))
    ) and not exists (
      select 1 from behavioral_attempts cross join lateral jsonb_array_elements(coalesce(behavioral_attempts.story_snapshot->'blocks', '[]'::jsonb)) as b
      where (b->>'type' = 'image' and (b->>'assetId')::int = journal_assets.id) or (b->>'type' = 'text' and b->>'text' ~ ('/api/assets/' || journal_assets.id::text || '([^0-9]|$)'))
    ) and not exists (select 1 from study_units cross join lateral jsonb_array_elements(study_units.blocks) as b where (b->>'type' = 'image' and (b->>'assetId')::int = journal_assets.id) or (b->>'type' = 'text' and b->>'text' ~ ('/api/assets/' || journal_assets.id::text || '([^0-9]|$)')))
    and not exists (
      select 1 from recall_cards
      where (question || E'\n' || answer) ~ ('/api/assets/' || journal_assets.id::text || '([^0-9]|$)')
    )
  `)) as unknown as { count?: number };
  return Number(result.count ?? 0);
}

export async function createJournalAsset(mimeType: string, bytes: Buffer): Promise<number> {
  const [row] = await db
    .insert(journalAssets)
    .values({ mimeType, bytes })
    .returning({ id: journalAssets.id });
  return row.id;
}

export async function getJournalAsset(
  id: number,
): Promise<{ mimeType: string; bytes: Buffer } | null> {
  const [row] = await db
    .select({ mimeType: journalAssets.mimeType, bytes: journalAssets.bytes })
    .from(journalAssets)
    .where(eq(journalAssets.id, id));
  return row ?? null;
}

export interface ActivityDraftData {
  attempts: { title: string; outcome: string }[];
  totalMinutes: number;
  successStreak: number;
}

export async function getActivityDraftData(studyDate: DateStr, today: DateStr): Promise<ActivityDraftData> {
  const attemptRows = await db
    .select({
      title: problems.title,
      outcome: attempts.outcome,
      attemptedAt: attempts.attemptedAt,
      durationSeconds: attempts.durationSeconds,
    })
    .from(attempts)
    .innerJoin(problems, eq(attempts.problemId, problems.id))
    .where(eq(attempts.studyDate, studyDate))
    .orderBy(asc(attempts.attemptedAt), asc(attempts.id));

  const dateRows = await db.selectDistinct({ d: attempts.studyDate }).from(attempts);
  const streaks = computeStreaks(
    dateRows.map((r) => r.d),
    today,
  );

  const totalSeconds = attemptRows.reduce((sum, r) => sum + (r.durationSeconds ?? 0), 0);

  return {
    attempts: attemptRows.map((r) => ({ title: r.title, outcome: r.outcome })),
    totalMinutes: Math.round(totalSeconds / 60),
    successStreak: streaks.current,
  };
}

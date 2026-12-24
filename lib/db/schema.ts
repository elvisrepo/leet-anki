import {
  boolean,
  bigint,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { DocumentReference } from '../knowledge-index-model';
import type { JournalBlock } from '../journal';
import type { DesignReferenceImage, DesignReview } from '../design';
import type { InsightResult, InsightSnapshot, InsightStatus } from '../ai-insights/contracts';
import { uniqueIndex } from 'drizzle-orm/pg-core';

export const difficultyEnum = pgEnum('difficulty', ['easy', 'medium', 'hard']);
export const outcomeEnum = pgEnum('outcome', ['independent', 'hints', 'solution', 'fail']);
export const statusEnum = pgEnum('status', ['not_started', 'attempted', 'solved', 'mastered']);

export type Difficulty = (typeof difficultyEnum.enumValues)[number];
export type Outcome = (typeof outcomeEnum.enumValues)[number];
export type Status = (typeof statusEnum.enumValues)[number];

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const topics = pgTable('topics', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull(),
});

export const problems = pgTable(
  'problems',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    track: text('track').notNull().default('dsa'),
    difficulty: difficultyEnum('difficulty').notNull(),
    topicId: integer('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    orderInTopic: integer('order_in_topic').notNull(),
    leetcodeUrl: text('leetcode_url').notNull(),
    neetcodeUrl: text('neetcode_url'),
    isPremium: boolean('is_premium').notNull().default(false),
    patternTags: text('pattern_tags').array().notNull().default([]),
    interviewPrompts: text('interview_prompts').array().notNull().default([]),
    description: text('description'),
    referenceImages: jsonb('reference_images').$type<DesignReferenceImage[]>().notNull().default([]),
  },
  (t) => [unique('problems_topic_order_unique').on(t.topicId, t.orderInTopic)],
);

export const progress = pgTable(
  'progress',
  {
    problemId: integer('problem_id')
      .primaryKey()
      .references(() => problems.id, { onDelete: 'cascade' }),
    status: statusEnum('status').notNull().default('not_started'),
    firstAttemptAt: timestamp('first_attempt_at', { withTimezone: true }),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
    solvedAt: timestamp('solved_at', { withTimezone: true }),
    nextReviewDate: date('next_review_date'),
    successStreak: integer('success_streak').notNull().default(0),
    easeFactor: real('ease_factor').notNull().default(2.5),
    intervalDays: integer('interval_days').notNull().default(0),
    repetitions: integer('repetitions').notNull().default(0),
    totalAttempts: integer('total_attempts').notNull().default(0),
    lastOutcome: outcomeEnum('last_outcome'),
    keyInsight: text('key_insight'),
    commonMistake: text('common_mistake'),
    notes: text('notes'),
    notesFormat: text('notes_format').$type<'plain' | 'markdown'>().notNull().default('plain'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('progress_next_review_date_idx').on(t.nextReviewDate)],
);

export const problemLists = pgTable('problem_lists', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
});

export const problemListMemberships = pgTable(
  'problem_list_memberships',
  {
    listId: integer('list_id').notNull().references(() => problemLists.id, { onDelete: 'cascade' }),
    problemId: integer('problem_id').notNull().references(() => problems.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.listId, t.problemId] }),
    unique('problem_list_position_unique').on(t.listId, t.position),
    index('problem_list_memberships_problem_idx').on(t.problemId),
  ],
);

export const attempts = pgTable(
  'attempts',
  {
    id: serial('id').primaryKey(),
    problemId: integer('problem_id')
      .notNull()
      .references(() => problems.id, { onDelete: 'cascade' }),
    attemptedAt: timestamp('attempted_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    studyDate: date('study_date').notNull(),
    outcome: outcomeEnum('outcome').notNull(),
    durationSeconds: integer('duration_seconds'),
    notes: text('notes'),
    code: text('code'),
    scene: jsonb('scene'),
    designReview: jsonb('design_review').$type<DesignReview | null>(),
  },
  (t) => [
    index('attempts_problem_idx').on(t.problemId, t.attemptedAt),
    index('attempts_study_date_idx').on(t.studyDate),
  ],
);

export const attemptInsights = pgTable('attempt_insights', {
  id: text('id').primaryKey(),
  attemptId: integer('attempt_id').notNull().references(() => attempts.id, { onDelete: 'cascade' }),
  status: text('status').$type<InsightStatus>().notNull().default('queued'),
  model: text('model').notNull(),
  fingerprint: text('fingerprint').notNull(),
  generation: text('generation').notNull().default('original'),
  input: jsonb('input').$type<InsightSnapshot>().notNull(),
  result: jsonb('result').$type<InsightResult | null>(),
  error: text('error'),
  usage: jsonb('usage').$type<Record<string, number> | null>(),
  claimToken: text('claim_token'),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  cancelRequestedAt: timestamp('cancel_requested_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}, (t) => [
  unique('attempt_insights_request_unique').on(t.attemptId, t.fingerprint, t.generation),
  uniqueIndex('attempt_insights_active_unique').on(t.attemptId).where(sql`${t.status} in ('queued', 'running')`),
  index('attempt_insights_queue_idx').on(t.status, t.createdAt),
]);
export const attemptInsightArtifacts = pgTable('attempt_insight_artifacts', {
  insightId: text('insight_id').notNull().references(() => attemptInsights.id, { onDelete: 'cascade' }),
  id: text('id').notNull(), bytes: bytea('bytes').notNull(), hash: text('hash').notNull(),
  width: integer('width').notNull(), height: integer('height').notNull(),
}, (t) => [primaryKey({ columns: [t.insightId, t.id] })]);
// Operational request budgets intentionally survive deleting reviews and JSON restores.
export const insightDailyUsage = pgTable('insight_daily_usage', {
  day: date('day').primaryKey(), requests: integer('requests').notNull().default(0),
  lastRequestedAt: timestamp('last_requested_at', { withTimezone: true }),
});
export const insightWorkerHealth = pgTable('insight_worker_health', {
  id: text('id').primaryKey(), heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }).notNull(),
});

/**
 * Screen + microphone replay captured in the solve workspace and attached when
 * the attempt is logged. New recordings live on disk; `bytes` remains for
 * legacy audio recordings created before file-backed video.
 */
export const attemptRecordings = pgTable(
  'attempt_recordings',
  {
    id: serial('id').primaryKey(),
    problemId: integer('problem_id')
      .notNull()
      .references(() => problems.id, { onDelete: 'cascade' }),
    attemptId: integer('attempt_id').references(() => attempts.id, { onDelete: 'cascade' }),
    mimeType: text('mime_type').notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    /** Relative file name under the recording directory; null for legacy DB recordings. */
    fileName: text('file_name').unique(),
    /** Size of the file on disk; null for legacy DB recordings. */
    byteSize: integer('byte_size'),
    bytes: bytea('bytes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('attempt_recordings_attempt_unique').on(t.attemptId),
    index('attempt_recordings_problem_idx').on(t.problemId),
  ],
);

export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  timezone: text('timezone').notNull().default('America/Los_Angeles'),
  dailyNewTarget: integer('daily_new_target').notNull().default(2),
  dailyReviewCap: integer('daily_review_cap').notNull().default(20),
  theme: text('theme').notNull().default('dark'),
  scheduler: text('scheduler').notNull().default('ladder'),
});

export const reminderLog = pgTable('reminder_log', {
  id: serial('id').primaryKey(),
  studyDate: date('study_date').notNull().unique(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  dueCount: integer('due_count').notNull(),
});

export const designBoards = pgTable('design_boards', {
  problemId: integer('problem_id')
    .primaryKey()
    .references(() => problems.id, { onDelete: 'cascade' }),
  scene: jsonb('scene').notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Cached LeetCode statement (sanitized HTML) for the solve workspace. */
export const problemDescriptions = pgTable('problem_descriptions', {
  problemId: integer('problem_id')
    .primaryKey()
    .references(() => problems.id, { onDelete: 'cascade' }),
  html: text('html').notNull(),
  /** Python 3 starter code; '' when LeetCode has no Python 3 snippet, null when not fetched yet. */
  python3: text('python3'),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Public LeetCode editorial cache, fetched only when the Solution tab is opened. */
export const problemSolutions = pgTable('problem_solutions', {
  problemId: integer('problem_id').primaryKey().references(() => problems.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  content: text('content').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

/** User-authored solution documents share the journal block model. */
export const problemSolutionNotes = pgTable('problem_solution_notes', {
  problemId: integer('problem_id').primaryKey().references(() => problems.id, { onDelete: 'cascade' }),
  blocks: jsonb('blocks').$type<JournalBlock[]>().notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Working Python draft for a problem's solve workspace. */
export const problemCode = pgTable('problem_code', {
  problemId: integer('problem_id')
    .primaryKey()
    .references(() => problems.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Track = 'dsa' | 'design';

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: serial('id').primaryKey(),
    entryDate: date('entry_date').notNull(),
    title: text('title'),
    tags: text('tags').array().notNull().default([]),
    pinned: boolean('pinned').notNull().default(false),
    blocks: jsonb('blocks').$type<JournalBlock[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [index('journal_entries_entry_date_idx').on(t.entryDate)],
);

export const journalAssets = pgTable('journal_assets', {
  id: serial('id').primaryKey(),
  mimeType: text('mime_type').notNull(),
  bytes: bytea('bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Standalone notes use the journal's block/asset model and stable portable IDs. */
export const knowledgeNotes = pgTable('knowledge_notes', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  folder: text('folder').notNull().default(''),
  tags: text('tags').array().notNull().default([]),
  blocks: jsonb('blocks').$type<JournalBlock[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const knowledgeFolders = pgTable('knowledge_folders', {
  path: text('path').primaryKey(),
});

/** Navigation preference; pinning does not edit note content or graph links. */
export const knowledgeNotePins = pgTable('knowledge_note_pins', {
  noteId: text('note_id').primaryKey().references(() => knowledgeNotes.id, { onDelete: 'cascade' }),
});

/** Derived catalog/search/link data. Source documents remain authoritative. */
export const knowledgeDocumentIndex = pgTable('knowledge_document_index', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  href: text('href').notNull(),
  folder: text('folder').notNull().default(''),
  tags: text('tags').array().notNull().default([]),
  searchText: text('search_text').notNull().default(''),
  searchFragments: jsonb('search_fragments').$type<{ id: string; start: number; length: number }[]>().notNull().default([]),
  normalizedText: text('normalized_text').notNull().default(''),
  references: jsonb('references').$type<DocumentReference[]>().notNull().default([]),
  referenceKeys: text('reference_keys').array().notNull().default([]),
  outgoing: text('outgoing').array().notNull().default([]),
  unresolved: text('unresolved').array().notNull().default([]),
  sourceUpdatedAt: text('source_updated_at').notNull().default(''),
  deleted: boolean('deleted').notNull().default(false),
  revision: bigint('revision', { mode: 'bigint' }).notNull().default(sql`0`),
}, (table) => [
  index('knowledge_document_index_revision_idx').on(table.revision),
  index('knowledge_document_index_refs_idx').using('gin', table.referenceKeys),
  index('knowledge_document_index_search_idx').using('gin', table.normalizedText.op('gin_trgm_ops')),
]);
export const knowledgeIndexDirty = pgTable('knowledge_index_dirty', {
  documentId: text('document_id').primaryKey(),
  generation: integer('generation').notNull().default(1),
});
export const knowledgeIndexState = pgTable('knowledge_index_state', {
  searchLocationsVersion: integer('search_locations_version').notNull().default(0),
  id: integer('id').primaryKey(),
  epoch: text('epoch').notNull().default(sql`gen_random_uuid()::text`),
  revision: bigint('revision', { mode: 'bigint' }).notNull().default(sql`0`),
});

/** Learning resources keep source files separate from notes and annotations. */
export const studyResources = pgTable('study_resources', {
  id: text('id').primaryKey(), title: text('title').notNull(), topic: text('topic').notNull().default(''),
  kind: text('kind').$type<import('../study').StudyKind>().notNull(), sourceUrl: text('source_url'),
  topicId: text('topic_id').references((): AnyPgColumn => studyResources.id, { onDelete: 'set null' }),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0), completed: boolean('completed').notNull().default(false),
  fileName: text('file_name'), byteSize: integer('byte_size').notNull().default(0), pageCount: integer('page_count'),
  lastUnitId: text('last_unit_id'),
  outlineImported: boolean('outline_imported').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});
export const studyUnits = pgTable('study_units', {
  id: text('id').primaryKey(), resourceId: text('resource_id').notNull().references(() => studyResources.id, { onDelete: 'cascade' }),
  parentId: text('parent_id'), title: text('title').notNull(), sortOrder: integer('sort_order').notNull().default(0),
  pageStart: integer('page_start'), pageEnd: integer('page_end'), sourceUrl: text('source_url'),
  lastPage: integer('last_page').notNull().default(1), lastSeconds: integer('last_seconds').notNull().default(0),
  lastVideoId: text('last_video_id'),
  completed: boolean('completed').notNull().default(false), blocks: jsonb('blocks').$type<JournalBlock[]>().notNull().default([]),
  tags: text('tags').array().notNull().default([]), updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  noteRevision: integer('note_revision').notNull().default(0),
}, (table) => [index('study_units_resource_idx').on(table.resourceId)]);
export const studyAnnotations = pgTable('study_annotations', {
  id: text('id').primaryKey(), resourceId: text('resource_id').notNull().references(() => studyResources.id, { onDelete: 'cascade' }),
  unitId: text('unit_id').notNull().references(() => studyUnits.id, { onDelete: 'cascade' }),
  page: integer('page').notNull(), text: text('text').notNull().default(''), comment: text('comment').notNull().default(''), color: text('color').notNull().default('#facc15'),
  kind: text('kind').$type<'annotation' | 'bookmark'>().notNull().default('annotation'), data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('study_annotations_resource_idx').on(table.resourceId)]);

/** Stories reuse normal Notes documents, assets, links, autosave and Trash. */
export const behavioralStories = pgTable('behavioral_stories', {
  noteId: text('note_id').primaryKey().references(() => knowledgeNotes.id, { onDelete: 'cascade' }),
  level: text('level').notNull().default('senior'),
  ready: boolean('ready').notNull().default(false),
});
export const behavioralQuestions = pgTable('behavioral_questions', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  focus: text('focus').array().notNull().default([]),
  kind: text('kind').notNull().default('experience'),
  company: text('company').notNull().default(''),
});
export const behavioralStoryQuestions = pgTable('behavioral_story_questions', {
  noteId: text('note_id').notNull().references(() => behavioralStories.noteId, { onDelete: 'cascade' }),
  questionId: text('question_id').notNull(),
}, (t) => [primaryKey({ columns: [t.noteId, t.questionId] })]);
export const behavioralAttempts = pgTable('behavioral_attempts', {
  id: text('id').primaryKey(),
  questionId: text('question_id').notNull(),
  questionTitle: text('question_title').notNull(),
  questionFocus: text('question_focus').array().notNull().default([]),
  storyId: text('story_id').references(() => knowledgeNotes.id, { onDelete: 'set null' }),
  storySnapshot: jsonb('story_snapshot').$type<import('../behavioral/catalog').StorySnapshot | null>(),
  targetLevel: text('target_level').notNull(),
  company: text('company').notNull().default(''),
  durationSeconds: integer('duration_seconds').notNull(),
  fileName: text('file_name').unique(),
  mimeType: text('mime_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  review: jsonb('review').$type<import('../behavioral/catalog').SelfReview>().notNull().default({ ratings: {}, strengths: '', improve: '', followUp: '' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('behavioral_attempts_question_idx').on(t.questionId, t.createdAt)]);

/** Concrete learning points, independently resolved without changing problem scheduling. */
export const learningMistakes = pgTable('learning_mistakes', {
  id: text('id').primaryKey(),
  problemId: integer('problem_id').notNull().references(() => problems.id, { onDelete: 'cascade' }),
  attemptId: integer('attempt_id').references(() => attempts.id, { onDelete: 'set null' }),
  category: text('category').$type<import('../mistakes').MistakeInput['category']>().notNull(),
  description: text('description').notNull(), followUp: text('follow_up').notNull(),
  noteId: text('note_id').references(() => knowledgeNotes.id, { onDelete: 'set null' }),
  practiceProblemId: integer('practice_problem_id').references(() => problems.id, { onDelete: 'set null' }),
  source: text('source').$type<'manual' | 'ai'>().notNull().default('manual'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (table) => [index('learning_mistakes_problem_idx').on(table.problemId), index('learning_mistakes_attempt_idx').on(table.attemptId), index('learning_mistakes_open_idx').on(table.resolvedAt)]);

// Decks created independently of cards. Cards can still introduce their own deck names.
export const recallDecks = pgTable('recall_decks', {
  name: text('name').primaryKey(),
});

export const recallCards = pgTable('recall_cards', {
  presentation: jsonb('presentation').$type<import('../recall-presentation').RecallPresentation>().notNull().default({ format: 'plain', cloze: null }),
  deck: text('deck').notNull().default('General'), tags: text('tags').array().notNull().default([]),
  sourceUrl: text('source_url'), importKey: text('import_key').unique(),
  id: text('id').primaryKey(), question: text('question').notNull(), answer: text('answer').notNull(),
  noteId: text('note_id').references(() => knowledgeNotes.id, { onDelete: 'set null' }),
  studyUnitId: text('study_unit_id').references(() => studyUnits.id, { onDelete: 'set null' }),
  annotationId: text('annotation_id').references(() => studyAnnotations.id, { onDelete: 'set null' }),
  blockId: text('block_id'), page: integer('page'), seconds: integer('seconds'), videoId: text('video_id'),
  sourceTitle: text('source_title').notNull(),
  schedule: jsonb('schedule').$type<import('../recall').RecallSchedule>().notNull(),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  suspended: boolean('suspended').notNull().default(false), version: integer('version').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('recall_cards_deck_idx').on(t.deck), index('recall_cards_due_idx').on(t.suspended, t.dueAt), index('recall_cards_note_idx').on(t.noteId), index('recall_cards_unit_idx').on(t.studyUnitId)]);
export const recallReviews = pgTable('recall_reviews', {
  id: text('id').primaryKey(), cardId: text('card_id').notNull().references(() => recallCards.id, { onDelete: 'cascade' }),
  rating: text('rating').$type<import('../recall').RecallRating>().notNull(), previousVersion: integer('previous_version').notNull(),
  before: jsonb('before').$type<import('../recall').RecallSchedule>().notNull(), after: jsonb('after').$type<import('../recall').RecallSchedule>().notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }).notNull(),
}, (t) => [index('recall_reviews_card_idx').on(t.cardId, t.reviewedAt)]);

/** Focus workdays retain their own timezone and goal snapshots. Only one day may be unfinished. */
export const focusWorkdays = pgTable('focus_workdays', {
  date: date('date').primaryKey(),
  closed: boolean('closed').notNull().default(false),
  data: jsonb('data').$type<import('../focus/model').FocusDay>().notNull(),
}, t => [uniqueIndex('focus_one_open_day').on(t.closed).where(sql`${t.closed} = false`)]);
export const focusPreferences = pgTable('focus_preferences', {
  id: integer('id').primaryKey().default(1),
  data: jsonb('data').$type<import('../focus/model').FocusGoal>().notNull(),
});

/** The personal planning board uses stable task IDs, including links from Focus snapshots. */
export const planningBoards = pgTable('planning_boards', {
  id: integer('id').primaryKey().default(1),
  data: jsonb('data').$type<import('../planning/model').PlanningBoard>().notNull(),
});

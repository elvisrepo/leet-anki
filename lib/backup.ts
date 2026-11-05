import { planningBoardSchema, type PlanningBoard } from './planning/model';
import { focusBackupSchema, type FocusBackup } from './focus/backup';
import { notebookAssetIds } from './notebook-assets';
import { recallAssetReferences } from './recall-assets';
import { recallBackupSchema, type RecallBackup } from './recall';
import { mistakeBackupRow, type MistakeBackup } from './mistakes';
import { z } from 'zod';
import { validateBehavioralBackup, type BehavioralBackup } from './behavioral/backup';
import type { StudyBackup } from './study';
import { validateStudyBackup } from './study-backup';
import { validateInsightBackup, type InsightBackup } from './ai-insights/contracts';
/**
 * Export/import payload for JSON backup (T304).
 * Pure validation + shaping — no I/O, safe to unit test.
 */

import {
  isSupportedAudioMime,
  MAX_AUDIO_BASE64_CHARS,
  MAX_RECORDING_SECONDS,
} from './recording';
import { IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, validateBlocks, type JournalBlock } from './journal';
import { isDesignReview, type DesignReview } from './design';
import { normalizeFolder } from './knowledge';

export type ExportOutcome = 'independent' | 'hints' | 'solution' | 'fail';
export type ExportStatus = 'not_started' | 'attempted' | 'solved' | 'mastered';

export interface ExportSettings {
  timezone: string;
  dailyNewTarget: number;
  dailyReviewCap: number;
  theme: string;
  scheduler?: 'ladder' | 'sm2';
}

export interface ExportProgressRow {
  problemSlug: string;
  status: ExportStatus;
  nextReviewDate: string | null;
  successStreak: number;
  totalAttempts: number;
  lastOutcome: ExportOutcome | null;
  solvedAt: string | null;
  firstAttemptAt: string | null;
  lastAttemptAt: string | null;
  keyInsight: string | null;
  commonMistake: string | null;
  notes: string | null;
  notesFormat?: 'plain' | 'markdown';
  easeFactor?: number;
  intervalDays?: number;
  repetitions?: number;
}

export interface ExportAttemptAudio {
  mimeType: string;
  durationSeconds: number;
  /** Base64-encoded audio bytes. */
  bytes: string;
}

export interface ExportAttemptRow {
  /** Reviews are nested under their attempt so restore can remap database IDs. */
  insights?: InsightBackup[];
  problemSlug: string;
  attemptedAt: string;
  studyDate: string;
  outcome: ExportOutcome;
  durationSeconds: number | null;
  notes: string | null;
  /** Python solution snapshot; absent on backups created before attempt code snapshots. */
  code?: string | null;
  /** Excalidraw snapshot; absent on backups created before attempt scene snapshots were exported. */
  scene?: Record<string, unknown> | null;
  /** Narration attached to this attempt; absent on backups created before audio. */
  audio?: ExportAttemptAudio | null;
  /** Structured design self-review; absent on DSA attempts and older backups. */
  designReview?: DesignReview | null;
}

export interface ExportBoardRow {
  problemSlug: string;
  scene: Record<string, unknown>;
  updatedAt: string;
}

export interface ExportJournalEntryRow {
  id?: number;
  entryDate: string;
  title: string | null;
  tags?: string[];
  pinned?: boolean;
  /** Image blocks reference `journalAssets` by their original asset id. */
  blocks: JournalBlock[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface ExportJournalAssetRow {
  mimeType: string;
  /** Base64-encoded image bytes. */
  bytes: string;
}

export interface ExportPayload {
  planning?: PlanningBoard;
  focus?: FocusBackup;
  recall?: RecallBackup;
  mistakes?: MistakeBackup[];
  behavioral?: BehavioralBackup;
  study?: StudyBackup;
  version: 1;
  exportedAt: string;
  settings: ExportSettings;
  progress: ExportProgressRow[];
  attempts: ExportAttemptRow[];
  designBoards?: ExportBoardRow[];
  journalEntries?: ExportJournalEntryRow[];
  solutionNotes?: { problemSlug: string; blocks: JournalBlock[]; updatedAt: string }[];
  /** Keyed by original asset id (stringified); image blocks reference these keys. */
  journalAssets?: Record<string, ExportJournalAssetRow>;
  knowledgeNotes?: { id: string; title: string; folder: string; tags: string[]; blocks: JournalBlock[]; createdAt: string; updatedAt: string; pinned?: boolean; deletedAt?: string | null }[];
  knowledgeFolders?: string[];
}

export interface ImportSummary {
  recallCards?: number;
  mistakes?: number;
  studyResources?: number;
  studyUnits?: number;
  progress: number;
  attempts: number;
  /** Undefined when the backup predates design boards (import leaves existing boards untouched). */
  boards?: number;
  /** Undefined when the backup predates journal export (import leaves entries untouched). */
  journalEntries?: number;
  solutionNotes?: number;
  knowledgeNotes?: number;
  settings: ExportSettings;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OUTCOMES: readonly string[] = ['independent', 'hints', 'solution', 'fail'];
const STATUSES: readonly string[] = ['not_started', 'attempted', 'solved', 'mastered'];
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
/** base64 of a MAX_IMAGE_BYTES image, rounded up, plus padding slack */
const MAX_ASSET_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNullableString(v: unknown): v is string | null {
  return v === null || typeof v === 'string';
}

function isIsoDate(v: unknown): boolean {
  return typeof v === 'string' && DATE_RE.test(v);
}

function isIsoTimestamp(v: unknown): boolean {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v));
}

export type ValidationResult =
  | { ok: true; payload: ExportPayload }
  | { ok: false; errors: string[] };

export function validateExport(input: unknown, options?: { studyPdfSizes: Record<string, number> }): ValidationResult {
  const errors: string[] = [];
  const push = (msg: string) => {
    if (errors.length < 20) errors.push(msg);
  };

  if (!isRecord(input)) return { ok: false, errors: ['Top level must be a JSON object'] };
  if (input.version !== 1) push(`Unsupported version: ${String(input.version)} (expected 1)`);
  if (!isIsoTimestamp(input.exportedAt)) push('exportedAt must be an ISO timestamp');

  if (!isRecord(input.settings)) {
    push('settings must be an object');
  } else {
    const s = input.settings;
    if (typeof s.timezone !== 'string' || !s.timezone) push('settings.timezone must be a non-empty string');
    if (typeof s.dailyNewTarget !== 'number' || s.dailyNewTarget < 0) push('settings.dailyNewTarget must be a number');
    if (typeof s.dailyReviewCap !== 'number' || s.dailyReviewCap < 0) push('settings.dailyReviewCap must be a number');
    if (typeof s.theme !== 'string') push('settings.theme must be a string');
    if (s.scheduler !== undefined && s.scheduler !== 'ladder' && s.scheduler !== 'sm2') {
      push('settings.scheduler must be "ladder" or "sm2"');
    }
  }

  if (!Array.isArray(input.progress)) {
    push('progress must be an array');
  } else {
    input.progress.forEach((row: unknown, i: number) => {
      if (!isRecord(row)) return push(`progress[${i}] must be an object`);
      if (typeof row.problemSlug !== 'string') push(`progress[${i}].problemSlug must be a string`);
      if (!STATUSES.includes(row.status as string)) push(`progress[${i}].status is invalid`);
      if (row.nextReviewDate !== null && !isIsoDate(row.nextReviewDate)) {
        push(`progress[${i}].nextReviewDate must be null or YYYY-MM-DD`);
      }
      if (typeof row.successStreak !== 'number') push(`progress[${i}].successStreak must be a number`);
      if (typeof row.totalAttempts !== 'number') push(`progress[${i}].totalAttempts must be a number`);
      if (row.lastOutcome !== null && !OUTCOMES.includes(row.lastOutcome as string)) {
        push(`progress[${i}].lastOutcome is invalid`);
      }
      if (row.solvedAt !== null && !isIsoTimestamp(row.solvedAt)) push(`progress[${i}].solvedAt must be null or ISO timestamp`);
      if (row.firstAttemptAt !== null && !isIsoTimestamp(row.firstAttemptAt)) push(`progress[${i}].firstAttemptAt must be null or ISO timestamp`);
      if (row.lastAttemptAt !== null && !isIsoTimestamp(row.lastAttemptAt)) push(`progress[${i}].lastAttemptAt must be null or ISO timestamp`);
      if (!isNullableString(row.keyInsight)) push(`progress[${i}].keyInsight must be null or string`);
      if (!isNullableString(row.commonMistake)) push(`progress[${i}].commonMistake must be null or string`);
      if (row.notesFormat !== undefined && !['plain','markdown'].includes(row.notesFormat as string)) push(`progress[${i}].notesFormat is invalid`);
      if (!isNullableString(row.notes)) push(`progress[${i}].notes must be null or string`);
      if (row.easeFactor !== undefined && typeof row.easeFactor !== 'number') {
        push(`progress[${i}].easeFactor must be a number`);
      }
      if (row.intervalDays !== undefined && typeof row.intervalDays !== 'number') {
        push(`progress[${i}].intervalDays must be a number`);
      }
      if (row.repetitions !== undefined && typeof row.repetitions !== 'number') {
        push(`progress[${i}].repetitions must be a number`);
      }
    });
  }

  if (!Array.isArray(input.attempts)) {
    push('attempts must be an array');
  } else {
    input.attempts.forEach((row: unknown, i: number) => {
      if (!isRecord(row)) return push(`attempts[${i}] must be an object`);
      if (typeof row.problemSlug !== 'string') push(`attempts[${i}].problemSlug must be a string`);
      if (row.insights !== undefined) {
        if (!Array.isArray(row.insights) || row.insights.length > 100) push(`attempts[${i}].insights must be an array of at most 100 reviews`);
        else for (const review of row.insights) {
          try { validateInsightBackup(review); } catch { push(`attempts[${i}].insights contains an invalid review`); }
        }
      }
      if (!isIsoTimestamp(row.attemptedAt)) push(`attempts[${i}].attemptedAt must be an ISO timestamp`);
      if (!isIsoDate(row.studyDate)) push(`attempts[${i}].studyDate must be YYYY-MM-DD`);
      if (!OUTCOMES.includes(row.outcome as string)) push(`attempts[${i}].outcome is invalid`);
      if (row.durationSeconds !== null && typeof row.durationSeconds !== 'number') {
        push(`attempts[${i}].durationSeconds must be null or number`);
      }
      if (!isNullableString(row.notes)) push(`attempts[${i}].notes must be null or string`);
      if (row.code !== undefined) {
        if (!isNullableString(row.code)) {
          push(`attempts[${i}].code must be null or string`);
        } else if (typeof row.code === 'string' && row.code.length > 200_000) {
          push(`attempts[${i}].code exceeds the 200k character limit`);
        }
      }
      if (row.scene !== undefined) {
        if (row.scene !== null && !isRecord(row.scene)) {
          push(`attempts[${i}].scene must be null or an object`);
        } else if (isRecord(row.scene) && JSON.stringify(row.scene).length > 4_000_000) {
          push(`attempts[${i}].scene exceeds the 4MB board limit`);
        }
      }
      if (
        row.designReview !== undefined &&
        row.designReview !== null &&
        !isDesignReview(row.designReview)
      ) {
        push(`attempts[${i}].designReview is invalid`);
      }
      if (row.audio !== undefined && row.audio !== null) {
        if (!isRecord(row.audio)) {
          push(`attempts[${i}].audio must be null or an object`);
        } else {
          if (
            typeof row.audio.mimeType !== 'string' ||
            !isSupportedAudioMime(row.audio.mimeType)
          ) {
            push(`attempts[${i}].audio.mimeType is not a supported audio type`);
          }
          if (
            typeof row.audio.durationSeconds !== 'number' ||
            !Number.isInteger(row.audio.durationSeconds) ||
            row.audio.durationSeconds <= 0 ||
            row.audio.durationSeconds > MAX_RECORDING_SECONDS
          ) {
            push(`attempts[${i}].audio.durationSeconds is out of range`);
          }
          if (
            typeof row.audio.bytes !== 'string' ||
            row.audio.bytes.length % 4 !== 0 ||
            !BASE64_RE.test(row.audio.bytes)
          ) {
            push(`attempts[${i}].audio.bytes must be base64`);
          } else if (row.audio.bytes.length > MAX_AUDIO_BASE64_CHARS) {
            push(`attempts[${i}].audio exceeds the 60MB recording limit`);
          }
        }
      }
    });
  }

  if (input.designBoards !== undefined) {
    if (!Array.isArray(input.designBoards)) {
      push('designBoards must be an array');
    } else {
      input.designBoards.forEach((row: unknown, i: number) => {
        if (!isRecord(row)) return push(`designBoards[${i}] must be an object`);
        if (typeof row.problemSlug !== 'string') {
          push(`designBoards[${i}].problemSlug must be a string`);
        }
        if (!isRecord(row.scene)) {
          push(`designBoards[${i}].scene must be an object`);
        } else if (JSON.stringify(row.scene).length > 4_000_000) {
          push(`designBoards[${i}].scene exceeds the 4MB board limit`);
        }
        if (!isIsoTimestamp(row.updatedAt)) {
          push(`designBoards[${i}].updatedAt must be an ISO timestamp`);
        }
      });
    }
  }

  if (input.journalAssets !== undefined) {
    if (!isRecord(input.journalAssets)) {
      push('journalAssets must be an object');
    } else {
      for (const [key, value] of Object.entries(input.journalAssets)) {
        if (!/^\d+$/.test(key)) {
          push(`journalAssets key "${key}" must be a numeric asset id`);
          continue;
        }
        if (!isRecord(value)) {
          push(`journalAssets[${key}] must be an object`);
          continue;
        }
        if (typeof value.mimeType !== 'string' || !IMAGE_MIME_TYPES.includes(value.mimeType)) {
          push(`journalAssets[${key}].mimeType is not a supported image type`);
        }
        if (
          typeof value.bytes !== 'string' ||
          value.bytes.length % 4 !== 0 ||
          !BASE64_RE.test(value.bytes)
        ) {
          push(`journalAssets[${key}].bytes must be base64`);
        } else if (value.bytes.length > MAX_ASSET_BASE64_CHARS) {
          push(`journalAssets[${key}].bytes exceeds the 5MB image limit`);
        }
      }
    }
  }

  if (input.journalEntries !== undefined) {
    if (!Array.isArray(input.journalEntries)) {
      push('journalEntries must be an array');
    } else {
      input.journalEntries.forEach((row: unknown, i: number) => {
        if (!isRecord(row)) return push(`journalEntries[${i}] must be an object`);
        if (row.id !== undefined && (!Number.isInteger(row.id) || (row.id as number) <= 0)) push(`journalEntries[${i}].id must be a positive integer`);
        if (!isIsoDate(row.entryDate)) push(`journalEntries[${i}].entryDate must be YYYY-MM-DD`);
        if (!isNullableString(row.title)) push(`journalEntries[${i}].title must be null or string`);
        if (row.tags !== undefined && (!Array.isArray(row.tags) || row.tags.length > 30 || row.tags.some((tag: unknown) => typeof tag !== 'string' || tag.length > 50))) push(`journalEntries[${i}].tags must be up to 30 short strings`);
        if (row.deletedAt !== undefined && row.deletedAt !== null && !isIsoTimestamp(row.deletedAt)) push(`journalEntries[${i}] has an invalid Trash timestamp`);
        if (row.pinned !== undefined && typeof row.pinned !== 'boolean') push(`journalEntries[${i}].pinned must be a boolean`);
        if (!isIsoTimestamp(row.createdAt)) {
          push(`journalEntries[${i}].createdAt must be an ISO timestamp`);
        }
        if (!isIsoTimestamp(row.updatedAt)) {
          push(`journalEntries[${i}].updatedAt must be an ISO timestamp`);
        }
        const blocks = validateBlocks(row.blocks);
        if (!blocks.ok) {
          push(`journalEntries[${i}].blocks: ${blocks.error}`);
          return;
        }
        for (const id of notebookAssetIds(blocks.blocks)) if (!isRecord(input.journalAssets) || !isRecord(input.journalAssets[String(id)])) push(`journalEntries[${i}] references missing image asset ${id}`);
      });
    }
  }

  if (input.solutionNotes !== undefined) {
    if (!Array.isArray(input.solutionNotes)) push('solutionNotes must be an array');
    else input.solutionNotes.forEach((row: unknown, i: number) => {
      if (!isRecord(row)) return push(`solutionNotes[${i}] must be an object`);
      if (typeof row.problemSlug !== 'string' || !row.problemSlug) push(`solutionNotes[${i}] needs a problemSlug`);
      if (!isIsoTimestamp(row.updatedAt)) push(`solutionNotes[${i}] needs an updatedAt timestamp`);
      const blocks = validateBlocks(row.blocks);
      if (!blocks.ok) return push(`solutionNotes[${i}].blocks: ${blocks.error}`);
      for (const id of notebookAssetIds(blocks.blocks)) if (!isRecord(input.journalAssets) || !isRecord(input.journalAssets[String(id)])) push(`solutionNotes[${i}] references missing image asset ${id}`);
    });
  }

  if (input.knowledgeFolders !== undefined) {
    if (!Array.isArray(input.knowledgeFolders)) push('knowledgeFolders must be an array');
    else for (const path of input.knowledgeFolders) {
      try { if (typeof path !== 'string' || !path || normalizeFolder(path) !== path) push('Invalid knowledge folder path'); }
      catch { push('Invalid knowledge folder path'); }
    }
  }
  if (input.knowledgeNotes !== undefined) {
    if (!Array.isArray(input.knowledgeNotes)) push('knowledgeNotes must be an array');
    else {
      const ids = new Set<string>();
      input.knowledgeNotes.forEach((row: unknown, i: number) => {
        if (!isRecord(row)) return push(`knowledgeNotes[${i}] must be an object`);
        if (typeof row.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(row.id) || ids.has(row.id)) push(`knowledgeNotes[${i}] needs a unique stable id`);
        else ids.add(row.id);
        if (typeof row.title !== 'string' || !row.title.trim() || row.title.length > 200) push(`knowledgeNotes[${i}] needs a title under 200 characters`);
        try { if (typeof row.folder !== 'string' || normalizeFolder(row.folder) !== row.folder) push(`knowledgeNotes[${i}] has an invalid folder`); }
        catch { push(`knowledgeNotes[${i}] has an invalid folder`); }
        if (!Array.isArray(row.tags) || row.tags.length > 30 || row.tags.some((tag) => typeof tag !== 'string' || tag.length > 50)) push(`knowledgeNotes[${i}] has invalid tags`);
        if (!isIsoTimestamp(row.createdAt) || !isIsoTimestamp(row.updatedAt)) push(`knowledgeNotes[${i}] has invalid timestamps`);
        if (row.deletedAt !== undefined && row.deletedAt !== null && !isIsoTimestamp(row.deletedAt)) push(`knowledgeNotes[${i}] has an invalid Trash timestamp`);
        if (row.pinned !== undefined && typeof row.pinned !== 'boolean') push(`knowledgeNotes[${i}] has an invalid pin`);
        const blocks = validateBlocks(row.blocks);
        if (!blocks.ok) return push(`knowledgeNotes[${i}].blocks: ${blocks.error}`);
        for (const id of notebookAssetIds(blocks.blocks)) if (!isRecord(input.journalAssets) || !isRecord(input.journalAssets[String(id)])) push(`knowledgeNotes[${i}] references missing image asset ${id}`);
      });
    }
  }

  if (input.recall !== undefined) {
    const parsedRecall = recallBackupSchema.safeParse(input.recall);
    if (!parsedRecall.success) push('recall contains invalid cards, schedules, or review references');
    else for (const card of parsedRecall.data.cards) if (card.presentation.format === 'markdown') for (const ref of recallAssetReferences(card.question + '\n' + card.answer)) {
      if (!isRecord(input.journalAssets) || !isRecord(input.journalAssets[String(ref.id)])) push(`recall card ${card.id} references missing image asset ${ref.id}`);
    }
  }

  if (input.mistakes !== undefined) {
    const parsed = z.array(mistakeBackupRow).max(20000).safeParse(input.mistakes);
    if (!parsed.success) push('mistakes contains invalid learning points');
    else {
      const ids = new Set<string>();
      for (const row of parsed.data) {
        if (ids.has(row.id)) push('mistakes contains duplicate ids');
        ids.add(row.id);
        if (row.attemptIndex !== null) {
          const attempt = Array.isArray(input.attempts) ? input.attempts[row.attemptIndex] : undefined;
          if (!isRecord(attempt) || attempt.problemSlug !== row.problemSlug) push('mistakes references an invalid attempt');
        }
      }
    }
  }

  if (input.planning !== undefined && !planningBoardSchema.safeParse(input.planning).success) push('The planning board is invalid.');
  if (input.focus !== undefined && !focusBackupSchema.safeParse(input.focus).success) push('Focus workdays or preferences are invalid.');
  if (input.behavioral !== undefined) for (const error of validateBehavioralBackup(input.behavioral, input.knowledgeNotes, input.journalAssets)) push(error);
  if (input.study !== undefined) for (const error of validateStudyBackup(input.study, input.journalAssets, options?.studyPdfSizes)) push(error);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, payload: input as unknown as ExportPayload };
}

export function parseAndValidate(raw: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ['Not valid JSON'] };
  }
  return validateExport(parsed);
}

export function summarize(payload: ExportPayload): ImportSummary {
  return {
    recallCards: payload.recall?.cards.length,
    mistakes: payload.mistakes?.length,
    studyResources: payload.study?.resources.length,
    studyUnits: payload.study?.units.length,
    progress: payload.progress.length,
    attempts: payload.attempts.length,
    boards: payload.designBoards === undefined ? undefined : payload.designBoards.length,
    journalEntries:
      payload.journalEntries === undefined ? undefined : payload.journalEntries.length,
    solutionNotes: payload.solutionNotes?.length,
    knowledgeNotes: payload.knowledgeNotes?.length,
    settings: payload.settings,
  };
}

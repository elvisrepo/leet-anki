/**
 * Export/import payload for JSON backup (T304).
 * Pure validation + shaping — no I/O, safe to unit test.
 */

export type ExportOutcome = 'independent' | 'hints' | 'solution' | 'fail';
export type ExportStatus = 'attempted' | 'solved' | 'mastered';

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
  easeFactor?: number;
  intervalDays?: number;
  repetitions?: number;
}

export interface ExportAttemptRow {
  problemSlug: string;
  attemptedAt: string;
  studyDate: string;
  outcome: ExportOutcome;
  durationSeconds: number | null;
  notes: string | null;
}

export interface ExportBoardRow {
  problemSlug: string;
  scene: Record<string, unknown>;
  updatedAt: string;
}

export interface ExportPayload {
  version: 1;
  exportedAt: string;
  settings: ExportSettings;
  progress: ExportProgressRow[];
  attempts: ExportAttemptRow[];
  designBoards?: ExportBoardRow[];
}

export interface ImportSummary {
  progress: number;
  attempts: number;
  /** Undefined when the backup predates design boards (import leaves existing boards untouched). */
  boards?: number;
  settings: ExportSettings;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OUTCOMES: readonly string[] = ['independent', 'hints', 'solution', 'fail'];
const STATUSES: readonly string[] = ['attempted', 'solved', 'mastered'];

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

export function validateExport(input: unknown): ValidationResult {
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
      if (!isIsoTimestamp(row.attemptedAt)) push(`attempts[${i}].attemptedAt must be an ISO timestamp`);
      if (!isIsoDate(row.studyDate)) push(`attempts[${i}].studyDate must be YYYY-MM-DD`);
      if (!OUTCOMES.includes(row.outcome as string)) push(`attempts[${i}].outcome is invalid`);
      if (row.durationSeconds !== null && typeof row.durationSeconds !== 'number') {
        push(`attempts[${i}].durationSeconds must be null or number`);
      }
      if (!isNullableString(row.notes)) push(`attempts[${i}].notes must be null or string`);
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
    progress: payload.progress.length,
    attempts: payload.attempts.length,
    boards: payload.designBoards === undefined ? undefined : payload.designBoards.length,
    settings: payload.settings,
  };
}

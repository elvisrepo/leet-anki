'use server';

import { revalidatePath } from 'next/cache';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import {
  attemptRecordings,
  attempts,
  progress,
  problems,
  settings,
  type Outcome,
  type Status,
} from '@/lib/db/schema';
import { parseAndValidate, summarize, type ImportSummary } from '@/lib/backup';
import { todayInTz } from '@/lib/dates';
import {
  composeActivityDraft,
  IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  newTextBlock,
  validateBlocks,
} from '@/lib/journal';
import {
  appendQuickJournalText,
  applyImportPayload,
  createJournalAsset,
  createJournalEntry,
  trashJournalEntry,
  restoreJournalEntry,
  permanentlyDeleteJournalEntry,
  getActivityDraftData,
  getAttemptCode,
  getAttemptScene,
  getProblemDescription,
  saveSolutionNotes,
  getProblemLeetcodeUrl,
  getProblemsWithProgress,
  getSettings,
  getDesignBoard,
  saveDesignBoardVersioned,
  saveProblemCode,
  saveJournalEntryVersioned,
  getJournalEntry,
  reserveJournalDraftCopyId,
  copyJournalDraft,
  saveProblemDescription,
  snapshotBoardForAttempt,
  type ProblemCard,
} from '@/lib/queries';
import { fetchLeetcodeDescription, titleSlugFromUrl } from '@/lib/leetcode';
import { createBackup, restoreBackup } from '@/lib/db-backup';
import { isDesignReview, sceneHasElements, type DesignReview } from '@/lib/design';
import { schedule } from '@/lib/scheduler';
import { sm2Schedule } from '@/lib/sm2';
import { MAX_TIMER_SECONDS } from '@/lib/solve-timer';
import { requireAppAccess } from '@/lib/require-app-access';

const OUTCOMES: Outcome[] = ['independent', 'hints', 'solution', 'fail'];
const MAX_PROBLEM_CODE_CHARS = 200_000;

export type LogAttemptResult =
  | {
      ok: true;
      attemptId: number;
      outcome: Outcome;
      nextReviewDate: string;
      intervalDays: number;
      successStreak: number;
      status: Status;
      mastered: boolean;
    }
  | { ok: false; error: string };

class RecordingUnavailableError extends Error {}

export async function logAttempt(input: {
  problemId: number;
  outcome: Outcome;
  note?: string;
  scene?: unknown;
  code?: string;
  durationSeconds?: number;
  recordingId?: number;
  designReview?: DesignReview;
}): Promise<LogAttemptResult> {
  await requireAppAccess();
  if (!Number.isInteger(input.problemId) || input.problemId <= 0) {
    return { ok: false, error: 'Invalid problem id' };
  }
  if (!OUTCOMES.includes(input.outcome)) {
    return { ok: false, error: 'Invalid outcome' };
  }
  if (input.scene !== undefined) {
    if (typeof input.scene !== 'object' || input.scene === null) {
      return { ok: false, error: 'Invalid scene' };
    }
    if (JSON.stringify(input.scene).length > 4_000_000) {
      return { ok: false, error: 'Board too large to save' };
    }
  }
  if (
    input.code !== undefined &&
    (typeof input.code !== 'string' || input.code.length > MAX_PROBLEM_CODE_CHARS)
  ) {
    return { ok: false, error: 'Code is too long to save.' };
  }
  if (
    input.durationSeconds !== undefined &&
    (!Number.isFinite(input.durationSeconds) ||
      input.durationSeconds < 0 ||
      input.durationSeconds > MAX_TIMER_SECONDS)
  ) {
    return { ok: false, error: 'Invalid duration' };
  }
  if (
    input.recordingId !== undefined &&
    (!Number.isInteger(input.recordingId) || input.recordingId <= 0)
  ) {
    return { ok: false, error: 'Invalid recording' };
  }
  if (input.designReview !== undefined && !isDesignReview(input.designReview)) {
    return { ok: false, error: 'Invalid design review' };
  }

  try {
    const appSettings = await getSettings();
    const today = todayInTz(appSettings.timezone);
    const note = input.note?.trim() ? input.note.trim() : null;
    const code = input.code?.trim() ? input.code : null;
    const useSm2 = appSettings.scheduler === 'sm2';
    const scene =
      input.scene !== undefined
        ? sceneHasElements(input.scene)
          ? input.scene
          : null
        : await snapshotBoardForAttempt(input.problemId);

    const result = await db.transaction(async (tx) => {
      await tx.select({ id: problems.id }).from(problems).where(eq(problems.id, input.problemId)).for('update');
      const [existing] = await tx
        .select()
        .from(progress)
        .where(eq(progress.problemId, input.problemId));

      const nextStreak = input.outcome === 'fail' ? 0 : (existing?.successStreak ?? 0) + 1;

      const sm2Result = useSm2
        ? sm2Schedule(
            {
              state: {
                easeFactor: existing?.easeFactor ?? 2.5,
                intervalDays: existing?.intervalDays ?? 0,
                repetitions: existing?.repetitions ?? 0,
              },
              hasSolvedIndependently: existing?.solvedAt != null,
            },
            input.outcome,
            today,
          )
        : null;

      const scheduled = sm2Result
        ? { ...sm2Result, successStreak: nextStreak }
        : schedule(
            {
              currentStreak: existing?.successStreak ?? 0,
              hasSolvedIndependently: existing?.solvedAt != null,
              totalAttempts: existing?.totalAttempts ?? 0,
            },
            input.outcome,
            today,
          );

      const now = new Date();

      const [attempt] = await tx
        .insert(attempts)
        .values({
          problemId: input.problemId,
          attemptedAt: now,
          studyDate: today,
          outcome: input.outcome,
          durationSeconds:
            input.durationSeconds !== undefined ? Math.round(input.durationSeconds) : null,
          notes: note,
          code,
          scene,
          designReview: input.designReview ?? null,
        })
        .returning({ id: attempts.id });

      if (input.recordingId !== undefined) {
        const attached = await tx
          .update(attemptRecordings)
          .set({ attemptId: attempt.id })
          .where(
            and(
              eq(attemptRecordings.id, input.recordingId),
              eq(attemptRecordings.problemId, input.problemId),
              isNull(attemptRecordings.attemptId),
            ),
          )
          .returning({ id: attemptRecordings.id });
        if (attached.length === 0) throw new RecordingUnavailableError();
      }

      await tx
        .insert(progress)
        .values({
          problemId: input.problemId,
          status: scheduled.status,
          firstAttemptAt: now,
          lastAttemptAt: now,
          solvedAt: input.outcome === 'independent' ? now : null,
          nextReviewDate: scheduled.nextReviewDate,
          successStreak: scheduled.successStreak,
          totalAttempts: 1,
          lastOutcome: input.outcome,
          updatedAt: now,
          ...(sm2Result && {
            easeFactor: sm2Result.easeFactor,
            intervalDays: sm2Result.intervalDays,
            repetitions: sm2Result.repetitions,
          }),
        })
        .onConflictDoUpdate({
          target: progress.problemId,
          set: {
            status: scheduled.status,
            firstAttemptAt: sql`coalesce(${progress.firstAttemptAt}, excluded.first_attempt_at)`,
            lastAttemptAt: now,
            solvedAt: sql`coalesce(${progress.solvedAt}, excluded.solved_at)`,
            nextReviewDate: scheduled.nextReviewDate,
            successStreak: scheduled.successStreak,
            totalAttempts: sql`${progress.totalAttempts} + 1`,
            lastOutcome: input.outcome,
            updatedAt: now,
            ...(sm2Result && {
              easeFactor: sm2Result.easeFactor,
              intervalDays: sm2Result.intervalDays,
              repetitions: sm2Result.repetitions,
            }),
          },
        });

      return { ...scheduled, attemptId: attempt.id };
    });

    revalidatePath('/', 'layout');

    return {
      ok: true,
      attemptId: result.attemptId,
      outcome: input.outcome,
      nextReviewDate: result.nextReviewDate,
      intervalDays: result.intervalDays,
      successStreak: result.successStreak,
      status: result.status,
      mastered: result.status === 'mastered',
    };
  } catch (error) {
    if (error instanceof RecordingUnavailableError) {
      return { ok: false, error: 'The audio recording is no longer available. Try again.' };
    }
    console.error('logAttempt failed', error);
    return { ok: false, error: 'Could not record the attempt. Try again.' };
  }
}

export type SaveNotesResult = { ok: true } | { ok: false; error: string };

export async function updateProblemNotes(input: {
  problemId: number;
  keyInsight: string;
  commonMistake: string;
  notes: string;
  notesFormat?: 'plain' | 'markdown';
}): Promise<SaveNotesResult> {
  await requireAppAccess();
  if (!Number.isInteger(input.problemId) || input.problemId <= 0) {
    return { ok: false, error: 'Invalid problem id' };
  }

  if (input.notesFormat && !['plain','markdown'].includes(input.notesFormat)) return { ok:false,error:'Invalid notes format' };
  const clean = (value: string) => {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  try {
    const now = new Date();
    await db
      .insert(progress)
      .values({
        problemId: input.problemId,
        keyInsight: clean(input.keyInsight),
        commonMistake: clean(input.commonMistake),
        notes: clean(input.notes), notesFormat: input.notesFormat ?? 'plain',
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: progress.problemId,
        set: {
          keyInsight: clean(input.keyInsight),
          commonMistake: clean(input.commonMistake),
          notes: clean(input.notes), notesFormat: input.notesFormat ?? 'plain',
          updatedAt: now,
        },
      });

    revalidatePath(`/problems`, 'layout');
    revalidatePath('/notes', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('updateProblemNotes failed', error);
    return { ok: false, error: 'Could not save notes. Try again.' };
  }
}

export type UpdateSettingsResult = { ok: true } | { ok: false; error: string };

export type SaveBoardResult = import('@/lib/note-autosave').NoteSaveResult;

export async function saveBoard(input: {
  problemId: number;
  scene: unknown;
  version?: string;
}): Promise<SaveBoardResult> {
  await requireAppAccess();
  if (!Number.isInteger(input.problemId) || input.problemId <= 0) {
    return { ok: false, error: 'Invalid problem id' };
  }
  if (typeof input.scene !== 'object' || input.scene === null) {
    return { ok: false, error: 'Invalid scene' };
  }
  const serialized = JSON.stringify(input.scene);
  if (serialized.length > 4_000_000) {
    return { ok: false, error: 'Board too large to save' };
  }

  try {
    if (typeof input.version !== 'string' || (input.version !== 'absent' && !/^[a-f0-9]{32}$/.test(input.version))) return { ok: false, conflict: true, error: 'This drawing has no current version. Load the latest board or keep a copy.' };
    const version = await saveDesignBoardVersioned(input.problemId, input.scene, input.version);
    if (!version) return { ok: false, conflict: true, error: 'This board changed elsewhere. Your drawing has been kept.' };
    return { ok: true, version };
  } catch (error) {
    console.error('saveBoard failed', error);
    return { ok: false, error: 'Could not save the board. Try again.' };
  }
}

export async function loadLatestBoard(problemId: number) {
  await requireAppAccess();
  if (!Number.isSafeInteger(problemId) || problemId <= 0) throw new Error('Invalid problem');
  return getDesignBoard(problemId);
}
export async function copyBoardDraft(input: { id: string; problemId: number; scene: unknown }) {
  await requireAppAccess();
  if (!Number.isSafeInteger(input.problemId) || input.problemId <= 0 || typeof input.scene !== 'object' || !input.scene || JSON.stringify(input.scene).length > 4_000_000) return { ok: false as const, error: 'Invalid or oversized drawing.' };
  const { copyNoteDraft } = await import('@/app/notes/actions');
  const { problems } = await import('@/lib/db/schema');
  const [problem] = await db.select({ title: problems.title }).from(problems).where(eq(problems.id, input.problemId));
  return copyNoteDraft({ id: input.id, title: problem ? `${problem.title} · Whiteboard` : 'Whiteboard', folder: '', tags: [], blocks: [{ id: 'drawing', type: 'board', scene: input.scene }] });
}

export type AttemptSceneResult = { ok: true; scene: unknown } | { ok: false; error: string };

/** Load the board sketch snapshot that was stored with an attempt. */
export async function fetchAttemptScene(attemptId: number): Promise<AttemptSceneResult> {
  await requireAppAccess();
  if (!Number.isInteger(attemptId) || attemptId <= 0) {
    return { ok: false, error: 'Invalid attempt' };
  }
  try {
    const scene = await getAttemptScene(attemptId);
    if (!scene) return { ok: false, error: 'No sketch saved for this attempt.' };
    return { ok: true, scene };
  } catch (error) {
    console.error('fetchAttemptScene failed', error);
    return { ok: false, error: 'Could not load the sketch. Try again.' };
  }
}

export type AttemptCodeResult = { ok: true; code: string } | { ok: false; error: string };

/** Load the Python solution snapshot that was stored with an attempt. */
export async function fetchAttemptCode(attemptId: number): Promise<AttemptCodeResult> {
  await requireAppAccess();
  if (!Number.isInteger(attemptId) || attemptId <= 0) {
    return { ok: false, error: 'Invalid attempt' };
  }
  try {
    const code = await getAttemptCode(attemptId);
    if (code === null) return { ok: false, error: 'No code saved for this attempt.' };
    return { ok: true, code };
  } catch (error) {
    console.error('fetchAttemptCode failed', error);
    return { ok: false, error: 'Could not load the code. Try again.' };
  }
}

export type EnsureDescriptionResult =
  | { ok: true; html: string; python3: string | null; fetchedAt: string }
  | { ok: false; error: string };

/** Load the LeetCode statement for the solve workspace, fetching + caching it on first use. */
export async function ensureProblemDescription(input: {
  problemId: number;
  force?: boolean;
}): Promise<EnsureDescriptionResult> {
  await requireAppAccess();
  if (!Number.isInteger(input.problemId) || input.problemId <= 0) {
    return { ok: false, error: 'Invalid problem id' };
  }
  try {
    const cached = await getProblemDescription(input.problemId);
    if (!input.force && cached && cached.python3 !== null) {
      return {
        ok: true,
        html: cached.html,
        python3: cached.python3 || null,
        fetchedAt: cached.fetchedAt,
      };
    }
    const leetcodeUrl = await getProblemLeetcodeUrl(input.problemId);
    if (!leetcodeUrl) {
      if (cached) {
        return { ok: true, html: cached.html, python3: cached.python3 || null, fetchedAt: cached.fetchedAt };
      }
      return { ok: false, error: 'This problem has no LeetCode link.' };
    }
    const titleSlug = titleSlugFromUrl(leetcodeUrl);
    if (!titleSlug) {
      if (cached) {
        return { ok: true, html: cached.html, python3: cached.python3 || null, fetchedAt: cached.fetchedAt };
      }
      return { ok: false, error: 'Could not derive the LeetCode slug.' };
    }

    const fetched = await fetchLeetcodeDescription(titleSlug);
    if (!fetched.ok) {
      if (cached) {
        return { ok: true, html: cached.html, python3: cached.python3 || null, fetchedAt: cached.fetchedAt };
      }
      return fetched;
    }

    await saveProblemDescription(input.problemId, fetched.html, fetched.python3 ?? '');
    return {
      ok: true,
      html: fetched.html,
      python3: fetched.python3,
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error('ensureProblemDescription failed', error);
    return { ok: false, error: 'Could not load the description. Try again.' };
  }
}

export async function saveProblemSolutionNotes(input: { problemId: number; blocks: unknown }): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAppAccess();
  if (!Number.isInteger(input.problemId) || input.problemId <= 0) return { ok: false, error: 'Invalid problem id' };
  const validated = validateBlocks(input.blocks);
  if (!validated.ok) return validated;
  try {
    await saveSolutionNotes(input.problemId, validated.blocks);
    return { ok: true };
  } catch (error) {
    console.error('saveProblemSolutionNotes failed', error);
    return { ok: false, error: 'Could not save your solution. Try again.' };
  }
}

export type SaveProblemCodeResult = { ok: true } | { ok: false; error: string };

/** Autosave the Python draft typed in the solve workspace. */
export async function saveProblemCodeDraft(input: {
  problemId: number;
  code: string;
}): Promise<SaveProblemCodeResult> {
  await requireAppAccess();
  if (!Number.isInteger(input.problemId) || input.problemId <= 0) {
    return { ok: false, error: 'Invalid problem id' };
  }
  if (typeof input.code !== 'string' || input.code.length > MAX_PROBLEM_CODE_CHARS) {
    return { ok: false, error: 'Code is too long to save.' };
  }
  try {
    await saveProblemCode(input.problemId, input.code);
    return { ok: true };
  } catch (error) {
    console.error('saveProblemCodeDraft failed', error);
    return { ok: false, error: 'Could not save your code.' };
  }
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export async function updateSettings(formData: FormData): Promise<UpdateSettingsResult> {
  await requireAppAccess();
  const timezone = String(formData.get('timezone') ?? '').trim();
  const dailyNewTarget = Number(formData.get('dailyNewTarget'));
  const dailyReviewCap = Number(formData.get('dailyReviewCap'));
  const schedulerRaw = String(formData.get('scheduler') ?? 'ladder');
  const scheduler = schedulerRaw === 'sm2' ? 'sm2' : schedulerRaw === 'ladder' ? 'ladder' : null;

  if (!isValidTimeZone(timezone)) {
    return { ok: false, error: 'Invalid timezone. Use an IANA name like America/Los_Angeles.' };
  }
  if (
    !Number.isInteger(dailyNewTarget) ||
    dailyNewTarget < 0 ||
    dailyNewTarget > 50 ||
    !Number.isInteger(dailyReviewCap) ||
    dailyReviewCap < 1 ||
    dailyReviewCap > 200
  ) {
    return { ok: false, error: 'Targets out of range (new: 0–50, review cap: 1–200).' };
  }
  if (scheduler === null) {
    return { ok: false, error: 'Invalid scheduler choice.' };
  }

  try {
    await db
      .insert(settings)
      .values({ id: 1, timezone, dailyNewTarget, dailyReviewCap, scheduler })
      .onConflictDoUpdate({
        target: settings.id,
        set: { timezone, dailyNewTarget, dailyReviewCap, scheduler },
      });

    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('updateSettings failed', error);
    return { ok: false, error: 'Could not save settings. Try again.' };
  }
}


export type CreateEntryResult = { ok: true; id: number } | { ok: false; error: string };

export async function createEntry(input: {
  entryDate: string;
  title?: string;
  draftFromActivity?: boolean;
}): Promise<CreateEntryResult> {
  await requireAppAccess();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.entryDate)) {
    return { ok: false, error: 'Invalid date' };
  }
  const title = input.title?.trim() ? input.title.trim().slice(0, 200) : null;

  try {
    const blocks = [];
    if (input.draftFromActivity) {
      const appSettings = await getSettings();
      const draft = composeActivityDraft(
        await getActivityDraftData(input.entryDate, todayInTz(appSettings.timezone)),
      );
      if (draft) blocks.push(newTextBlock(draft));
    }
    const id = await createJournalEntry({ entryDate: input.entryDate, title, blocks });
    revalidatePath('/journal', 'layout');
    return { ok: true, id };
  } catch (error) {
    console.error('createEntry failed', error);
    return { ok: false, error: 'Could not create the entry. Try again.' };
  }
}

export type QuickWriteResult =
  | { ok: true; id: number; created: boolean }
  | { ok: false; error: string };

/** Dashboard quick-write: append a text block to today's journal entry (creating it if needed). */
export async function quickWriteEntry(input: { text: string }): Promise<QuickWriteResult> {
  await requireAppAccess();
  const text = input.text?.trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  if (text.length > 4000) return { ok: false, error: 'Keep it to 4000 characters or fewer.' };

  try {
    const appSettings = await getSettings();
    const today = todayInTz(appSettings.timezone);
    const result = await appendQuickJournalText(today, text);
    if (!result) return { ok: false, error: 'Could not add to the journal. Try again.' };
    revalidatePath('/');
    revalidatePath('/journal');
    revalidatePath(`/journal/${result.id}`);
    return { ok: true, id: result.id, created: result.created };
  } catch (error) {
    console.error('quickWriteEntry failed', error);
    return { ok: false, error: 'Could not add to the journal. Try again.' };
  }
}

export type SaveEntryResult = import('@/lib/note-autosave').NoteSaveResult;

export async function saveEntry(input: {
  id: number;
  title: string | null;
  blocks: unknown;
  tags?: string[];
  pinned?: boolean;
  version?: string;
}): Promise<SaveEntryResult> {
  await requireAppAccess();
  if (!Number.isInteger(input.id) || input.id <= 0) {
    return { ok: false, error: 'Invalid entry id' };
  }
  const validated = validateBlocks(input.blocks);
  if (!validated.ok) return { ok: false, error: validated.error };
  if ((input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.length > 30 || input.tags.some((tag) => typeof tag !== 'string' || tag.length > 50))) || (input.pinned !== undefined && typeof input.pinned !== 'boolean')) return { ok: false, error: 'Invalid journal metadata.' };

  const rawTitle = typeof input.title === 'string' ? input.title.trim() : '';
  const title = rawTitle ? rawTitle.slice(0, 200) : null;

  try {
    if (typeof input.version !== 'string' || !/^[a-f0-9]{32}$/.test(input.version)) return { ok: false, conflict: true, error: 'This draft has no current version. Load the latest entry or keep your draft as a copy.' };
    const version = await saveJournalEntryVersioned(input.id, { title, blocks: validated.blocks, tags: input.tags, pinned: input.pinned }, input.version);
    if (!version) return { ok: false, conflict: true, error: 'This entry changed elsewhere or was deleted. Your draft has been kept.' };
    return { ok: true, version };
  } catch (error) {
    console.error('saveEntry failed', error);
    return { ok: false, error: 'Could not save the entry. Try again.' };
  }
}

export async function loadLatestJournalEntry(id: number) {
  await requireAppAccess();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return getJournalEntry(id);
}
export async function reserveJournalCopy(): Promise<CreateEntryResult> {
  await requireAppAccess();
  try { return { ok: true, id: await reserveJournalDraftCopyId() }; }
  catch { return { ok: false, error: 'Could not prepare a draft copy. Your browser draft is retained; try again.' }; }
}
export async function copyEntryDraft(input: { id: number; entryDate: string; title: string; tags: string[]; pinned: boolean; blocks: unknown }): Promise<CreateEntryResult> {
  await requireAppAccess();
  if (!Number.isSafeInteger(input.id) || input.id <= 0 || input.id > 2147483647 || typeof input.entryDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.entryDate) || typeof input.title !== 'string' || !Array.isArray(input.tags) || input.tags.length > 30 || input.tags.some((tag) => typeof tag !== 'string' || tag.length > 50) || typeof input.pinned !== 'boolean') return { ok: false, error: 'Invalid journal draft.' };
  const valid = validateBlocks(input.blocks);
  if (!valid.ok) return valid;
  try {
    const copied = await copyJournalDraft(input.id, { entryDate: input.entryDate, title: `${input.title.trim().slice(0, 185) || 'Untitled'} (draft copy)`, tags: input.tags, pinned: input.pinned, blocks: valid.blocks });
    if (!copied) return { ok: false, error: 'The draft copy has changed. Your browser draft is retained.' };
    revalidatePath('/journal', 'layout');
    return { ok: true, id: input.id };
  } catch { return { ok: false, error: 'Could not keep the draft as a copy. Your browser draft is retained; try again.' }; }
}

export async function deleteEntry(id: number, version?: string): Promise<SaveEntryResult> {
  await requireAppAccess();
  if (!Number.isSafeInteger(id) || id <= 0 || typeof version !== 'string' || !/^[a-f0-9]{32}$/.test(version)) return { ok: false, conflict: true, error: 'Reload the entry before moving it to Trash.' };
  try {
    if (!await trashJournalEntry(id, version)) return { ok: false, conflict: true, error: 'This entry changed elsewhere or is already in Trash. Your draft is retained.' };
    revalidatePath('/journal', 'layout'); return { ok: true };
  } catch { return { ok: false, error: 'Could not move the entry to Trash. Try again.' }; }
}
export async function restoreEntry(id: number): Promise<{ ok: boolean; error?: string }> {
  await requireAppAccess();
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Invalid journal entry.' };
  try {
    if (!await restoreJournalEntry(id)) return { ok: false, error: 'This entry is no longer in Trash. Refresh and try again.' };
    revalidatePath('/journal', 'layout'); return { ok: true };
  } catch { return { ok: false, error: 'Could not restore the entry. Try again.' }; }
}
export async function permanentlyDeleteEntry(id: number): Promise<{ ok: boolean; error?: string }> {
  await requireAppAccess();
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Invalid journal entry.' };
  try {
    if (!await permanentlyDeleteJournalEntry(id)) return { ok: false, error: 'Only entries currently in Trash can be deleted permanently.' };
    revalidatePath('/journal', 'layout'); return { ok: true };
  } catch { return { ok: false, error: 'Could not delete the entry permanently. Try again.' }; }
}

export type ActivityDraftResult = { ok: true; draft: string } | { ok: false; error: string };

export async function pullActivityDraft(entryDate: string): Promise<ActivityDraftResult> {
  await requireAppAccess();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
    return { ok: false, error: 'Invalid date' };
  }
  try {
    const appSettings = await getSettings();
    const draft = composeActivityDraft(
      await getActivityDraftData(entryDate, todayInTz(appSettings.timezone)),
    );
    return { ok: true, draft };
  } catch (error) {
    console.error('pullActivityDraft failed', error);
    return { ok: false, error: 'Could not build the activity draft.' };
  }
}

export async function searchProblemsForLink(query: string): Promise<ProblemCard[]> {
  await requireAppAccess();
  const q = query.trim();
  if (q.length < 2) return [];
  const appSettings = await getSettings();
  const rows = await getProblemsWithProgress(todayInTz(appSettings.timezone), { q });
  return rows.slice(0, 8).map(({ id, slug, title, difficulty, status }) => ({
    id,
    slug,
    title,
    difficulty,
    status,
  }));
}

export type UploadAssetResult =
  | { ok: true; assetId: number }
  | { ok: false; error: string };

export async function uploadJournalAsset(formData: FormData): Promise<UploadAssetResult> {
  await requireAppAccess();
  const file = formData.get('file');
  if (!(file instanceof File)) return { ok: false, error: 'No file provided' };
  if (!IMAGE_MIME_TYPES.includes(file.type)) {
    return { ok: false, error: 'Unsupported image type (png, jpeg, webp, gif, avif)' };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Image is larger than 5MB' };
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const assetId = await createJournalAsset(file.type, bytes);
    return { ok: true, assetId };
  } catch (error) {
    console.error('uploadJournalAsset failed', error);
    return { ok: false, error: 'Could not upload the image. Try again.' };
  }
}

export type PreviewImportResult =
  | { ok: true; summary: ImportSummary; exportedAt: string }
  | { ok: false; errors: string[] };

export async function previewImport(raw: string): Promise<PreviewImportResult> {
  await requireAppAccess();
  const result = parseAndValidate(raw);
  if (!result.ok) return { ok: false, errors: result.errors };
  return { ok: true, summary: summarize(result.payload), exportedAt: result.payload.exportedAt };
}

export type ApplyImportResult =
  | { ok: true; progress: number; attempts: number; boards?: number; journalEntries?: number; solutionNotes?: number; knowledgeNotes?: number; studyResources?: number; skippedSlugs: string[]; recordings?: number; desktopRestored?: boolean; bookmarksRestored?: boolean; warnings?: string[] }
  | { ok: false; errors: string[] };

export async function applyImport(raw: string): Promise<ApplyImportResult> {
  await requireAppAccess();
  const result = parseAndValidate(raw);
  if (!result.ok) return { ok: false, errors: result.errors };

  try {
    const applied = await applyImportPayload(result.payload);
    revalidatePath('/', 'layout');
    return { ok: true, ...applied };
  } catch (error) {
    console.error('applyImport failed', error);
    return { ok: false, errors: ['Import failed while writing to the database.'] };
  }
}

export type CreateBackupResult = { ok: true; name: string; bytes: number } | { ok: false; error: string };

export async function createDatabaseBackup(): Promise<CreateBackupResult> {
  await requireAppAccess();
  try {
    const file = await createBackup();
    revalidatePath('/settings');
    return { ok: true, name: file.name, bytes: file.bytes };
  } catch (error) {
    console.error('createDatabaseBackup failed', error);
    return { ok: false, error: error instanceof Error ? error.message : 'Backup failed.' };
  }
}

export type RestoreBackupResult = { ok: true } | { ok: false; error: string };

export async function restoreDatabaseBackup(name: string): Promise<RestoreBackupResult> {
  await requireAppAccess();
  try {
    await restoreBackup(name);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (error) {
    console.error('restoreDatabaseBackup failed', error);
    return { ok: false, error: error instanceof Error ? error.message : 'Restore failed.' };
  }
}

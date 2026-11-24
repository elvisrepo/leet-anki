import { changePlanningBoard, taskArchived } from '../planning/model';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client';
import { focusPreferences, focusWorkdays, planningBoards, settings } from '../db/schema';
import { todayInTz } from '../dates';
import { changeFocusDay, FocusError, DEFAULT_FOCUS_GOAL, focusCommandSchema, focusDayView, focusSummary, newFocusDay, type FocusDay, type FocusPayload } from './model';

export const focusRequestSchema = z.object({ date: z.iso.date(), revision: z.number().int().min(0), command: focusCommandSchema, reviewDate: z.iso.date().optional() });
export class FocusConflict extends Error {}

export async function getNextPlannedFocusTask(today: string) {
  const [workday] = await db.select({ tasks: sql<FocusDay['tasks']>`${focusWorkdays.data}->'tasks'` })
    .from(focusWorkdays).where(and(eq(focusWorkdays.date, today), eq(focusWorkdays.closed, false)));
  return workday?.tasks.find(task => !task.done);
}

// One lock covers reads and mutations across tabs, app windows and server processes.
// This also prevents two focus sessions from starting concurrently on different dates.
export async function focusState(request?: unknown, now = new Date()): Promise<FocusPayload> {
  const input = request === undefined ? undefined : focusRequestSchema.parse(request);
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(18374629)`);
    const [config] = await tx.select().from(settings).where(eq(settings.id, 1));
    const timezone = config?.timezone ?? 'America/Los_Angeles', today = todayInTz(timezone, now);
    const [prefs] = await tx.select().from(focusPreferences).where(eq(focusPreferences.id, 1));
    let preferences = prefs?.data ?? DEFAULT_FOCUS_GOAL;
    const [open] = await tx.select().from(focusWorkdays).where(eq(focusWorkdays.closed, false));
    const [current] = open ? [open] : await tx.select().from(focusWorkdays).where(eq(focusWorkdays.date, today));
    const [latest] = current ? [] : await tx.select().from(focusWorkdays).orderBy(desc(focusWorkdays.date)).limit(1);
    let day = current?.data ?? latest?.data ?? newFocusDay(today, timezone, preferences);
    if (input) {
      const command = input.command;
      if (day.date !== input.date || day.revision !== input.revision) throw new FocusConflict('Focus changed in another view. Your view has been refreshed; try again.');
      if (command.type === 'resume' && day.date !== today) throw new FocusError('Start a new workday today instead of reopening a previous date.');
      let target = day;
      if (input.reviewDate && input.reviewDate !== day.date) {
        if (!day.finishedAt || !['reflection', 'session-edit', 'time-edit'].includes(command.type)) throw new FocusError('Finish today before editing a previous review.');
        const [previous] = await tx.select().from(focusWorkdays).where(and(eq(focusWorkdays.date, input.reviewDate), eq(focusWorkdays.closed, true)));
        if (!previous) throw new FocusError('Review not found.');
        target = previous.data;
      }
      if (command.type === 'new-day' && (!day.finishedAt || day.date === today)) throw new FocusError('Finish the previous workday first.');
      const [planning] = await tx.select().from(planningBoards).where(eq(planningBoards.id, 1));
      if (command.type === 'task-add' && command.boardTaskId) {
        const source = planning?.data.tasks.find(t => t.id === command.boardTaskId);
        if (!planning || !source || taskArchived(planning.data, source)) throw new FocusError('This board task is unavailable. Restore it on Board first.');
        command.title = source.title;
      }
      const changed = command.type === 'new-day'
        ? newFocusDay(today, timezone, preferences, day.nextTaskTitles)
        : changeFocusDay(target, command, now);
      if (command.type === 'task-edit') {
        const linked = changed.tasks.find(t => t.id === command.id);
        const source = planning?.data.tasks.find(t => t.id === linked?.boardTaskId);
        if (planning && source && linked && !taskArchived(planning.data, source) && (source.status === 'done') !== linked.done) {
          const board = changePlanningBoard(planning.data, { type: 'task-move', id: source.id, status: linked.done ? 'done' : 'ready', beforeId: null }, now);
          await tx.update(planningBoards).set({ data: board }).where(eq(planningBoards.id, 1));
        }
      }
      if (command.type === 'resume' && planning) for (const task of changed.tasks) {
        const source = planning.data.tasks.find(t => t.id === task.boardTaskId);
        if (source) task.done = source.status === 'done';
      }
      if (command.type === 'task-add' && command.boardTaskId) {
        const source = planning!.data.tasks.find(t => t.id === command.boardTaskId)!;
        changed.tasks[changed.tasks.length - 1].done = source.status === 'done';
      }
      await tx.insert(focusWorkdays).values({ date: changed.date, closed: Boolean(changed.finishedAt), data: changed }).onConflictDoUpdate({ target: focusWorkdays.date, set: { closed: Boolean(changed.finishedAt), data: changed } });
      if (target === day) day = changed;
      else {
        // A history edit also changes today's revision to serialize competing review edits.
        day = { ...day, revision: day.revision + 1 };
        await tx.update(focusWorkdays).set({ data: day }).where(eq(focusWorkdays.date, day.date));
      }
      if (command.type === 'goals') {
        preferences = command.goal;
        await tx.insert(focusPreferences).values({ id: 1, data: preferences }).onConflictDoUpdate({ target: focusPreferences.id, set: { data: preferences } });
      }
    }
    const history = day.finishedAt ? (await tx.select().from(focusWorkdays).where(eq(focusWorkdays.closed, true)).orderBy(desc(focusWorkdays.date))).map(row => focusSummary(row.data)) : null;
    return { today, day: focusDayView(day, now), preferences, history };
  });
}

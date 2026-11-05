import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client';
import { focusWorkdays, planningBoards, settings } from '../db/schema';
import { todayInTz } from '../dates';
import { changePlanningBoard, emptyPlanningBoard, PlanningConflict, PlanningError, planningCommandSchema } from './model';
const requestSchema = z.object({ revision: z.number().int().min(0), command: planningCommandSchema });
export async function planningState(request?: unknown) {
  const input = request === undefined ? null : requestSchema.safeParse(request);
  if (input && !input.success) throw new PlanningError(input.error.issues[0]?.message ?? 'Check the task details.');
  return db.transaction(async tx => {
    // Shared with Focus: explicit task completion can update both records atomically.
    await tx.execute(sql`select pg_advisory_xact_lock(18374629)`);
    const [config] = await tx.select().from(settings).where(eq(settings.id, 1));
    const today = todayInTz(config?.timezone ?? 'America/Los_Angeles');
    const [stored] = await tx.select().from(planningBoards).where(eq(planningBoards.id, 1));
    let board = stored?.data ?? emptyPlanningBoard();
    if (input?.success) {
      if (input.data.revision !== board.revision) throw new PlanningConflict('The board changed in another view. It has been refreshed; try again.');
      board = changePlanningBoard(board, input.data.command);
      await tx.insert(planningBoards).values({ id: 1, data: board }).onConflictDoUpdate({ target: planningBoards.id, set: { data: board } });
      const [open] = await tx.select().from(focusWorkdays).where(eq(focusWorkdays.closed, false));
      if (open) {
        let changed = false;
        for (const task of open.data.tasks) {
          const source = board.tasks.find(t => t.id === task.boardTaskId);
          if (source && task.done !== (source.status === 'done')) { task.done = source.status === 'done'; changed = true; }
        }
        if (changed) { open.data.revision++; await tx.update(focusWorkdays).set({ data: open.data }).where(eq(focusWorkdays.date, open.date)); }
      }
    }
    return { board, today };
  });
}

import { z } from 'zod';

export class FocusError extends Error {}
export const MAX_TASK_TITLE_LENGTH = 200;
const title = z.string().trim().min(1).max(MAX_TASK_TITLE_LENGTH);
const note = z.string().max(10000);
const id = z.uuid();
const stamp = z.iso.datetime();
export const MAX_NEXT_TASKS = 20;
const nextTaskTitles = z.array(title).max(MAX_NEXT_TASKS);
export const focusGoalSchema = z.object({
  mode: z.enum(['time', 'sessions', 'none']), target: z.number().min(0.25).max(1440),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).refine(v => new Set(v).size === v.length),
  breakMinutes: z.number().int().min(1).max(120), sound: z.boolean(),
}).refine(goal => goal.mode !== 'time' || goal.target <= 24, 'Focus-hour target cannot exceed 24 hours.').refine(goal => goal.mode !== 'sessions' || goal.target <= 100, 'Session target cannot exceed 100.');
export type FocusGoal = z.infer<typeof focusGoalSchema>;
export const DEFAULT_FOCUS_GOAL: FocusGoal = { mode: 'none', target: 4, workingDays: [1, 2, 3, 4, 5], breakMinutes: 10, sound: false };
export const focusDaySchema = z.object({
  date: z.iso.date(), timezone: z.string().min(1).max(100), revision: z.number().int().min(0), finishedAt: stamp.nullable(), reflection: note,
  goal: focusGoalSchema,
  tasks: z.array(z.object({ id, title, done: z.boolean(), boardTaskId: id.optional() })).max(200),
  nextTaskTitles: nextTaskTitles.optional(),
  sessions: z.array(z.object({ id, objective: title, title, note, taskIds: z.array(id).max(200), startedAt: stamp, endedAt: stamp.nullable(), secondsOverride: z.number().int().min(0).max(86400).nullable() })).max(500),
  breaks: z.array(z.object({ id, sessionId: id, startedAt: stamp, dueAt: stamp, endedAt: stamp.nullable(), reminderMuted: z.boolean().optional() })).max(500),
});
export type FocusDay = z.infer<typeof focusDaySchema>;
export const focusCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), objective: title, taskIds: z.array(id).max(200) }),
  z.object({ type: z.literal('end') }),
  z.object({ type: z.literal('break-end') }),
  z.object({ type: z.literal('break-set'), minutes: z.number().int().min(1).max(120) }),
  z.object({ type: z.literal('finish') }),
  z.object({ type: z.literal('resume') }),
  z.object({ type: z.literal('new-day') }),
  z.object({ type: z.literal('task-add'), title, boardTaskId: id.optional() }),
  z.object({ type: z.literal('task-edit'), id, title, done: z.boolean() }),
  z.object({ type: z.literal('task-remove'), id }),
  z.object({ type: z.literal('task-move'), id, direction: z.enum(['up', 'down']) }),
  z.object({ type: z.literal('session-edit'), id, title, note, taskIds: z.array(id).max(200) }),
  z.object({ type: z.literal('time-edit'), id, seconds: z.number().int().min(0).max(86400) }),
  z.object({ type: z.literal('reflection'), note }),
  z.object({ type: z.literal('next-tasks'), titles: nextTaskTitles }),
  z.object({ type: z.literal('goals'), goal: focusGoalSchema }),
]);
export type FocusCommand = z.infer<typeof focusCommandSchema>;
export function newFocusDay(date: string, timezone: string, goal: FocusGoal, plannedTitles: string[] = []): FocusDay {
  const tasks = plannedTitles.map(title => ({ id: crypto.randomUUID(), title, done: false }));
  return { date, timezone, revision: 0, finishedAt: null, reflection: '', goal: structuredClone(goal), tasks, sessions: [], breaks: [] };
}
export const activeFocus = (day: FocusDay) => day.sessions.find(s => !s.endedAt);
export const activeBreak = (day: FocusDay) => day.breaks.find(b => !b.endedAt);
export const sessionSeconds = (s: FocusDay['sessions'][number]) => s.secondsOverride ?? (s.endedAt ? Math.max(0, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000)) : 0);
export const breakSeconds = (b: FocusDay['breaks'][number]) => b.endedAt ? Math.max(0, Math.round((Date.parse(b.endedAt) - Date.parse(b.startedAt)) / 1000)) : 0;

export function changeFocusDay(original: FocusDay, command: FocusCommand, now = new Date()): FocusDay {
  const day = structuredClone(original), time = now.toISOString();
  const session = activeFocus(day), rest = activeBreak(day);
  const closeBreak = () => { if (rest) rest.endedAt = time; };
  if (day.finishedAt && !['resume', 'reflection', 'session-edit', 'time-edit', 'goals', 'next-tasks'].includes(command.type)) throw new FocusError('Resume today before making changes.');
  const taskIds = (ids: string[]) => [...new Set(ids)].filter(id => day.tasks.some(t => t.id === id));
  switch (command.type) {
    case 'new-day': throw new FocusError('Start the new day through Focus.');
    case 'start':
      if (session) throw new FocusError('A focus session is already running.');
      if (rest && now.getTime() < Date.parse(rest.dueAt)) throw new FocusError('Finish your break before starting focus.');
      closeBreak();
      day.sessions.push({ id: crypto.randomUUID(), objective: command.objective, title: command.objective, note: '', taskIds: taskIds(command.taskIds), startedAt: time, endedAt: null, secondsOverride: null });
      break;
    case 'end':
      if (!session) throw new FocusError('There is no running focus session.');
      session.endedAt = time;
      day.breaks.push({ id: crypto.randomUUID(), sessionId: session.id, startedAt: time, dueAt: new Date(now.getTime() + day.goal.breakMinutes * 60000).toISOString(), endedAt: null });
      break;
    case 'break-end':
      if (!rest) throw new FocusError('There is no running break.');
      // Preparing the next session dismisses the countdown, not actual break tracking.
      if (now.getTime() < Date.parse(rest.dueAt)) rest.dueAt = time;
      rest.reminderMuted = true; break;
    case 'break-set':
      if (!rest) throw new FocusError('There is no running break.');
      rest.dueAt = new Date(now.getTime() + command.minutes * 60000).toISOString(); rest.reminderMuted = false; break;
    case 'finish':
      if (day.finishedAt) throw new FocusError('This day is already finished.');
      if (session) session.endedAt = time;
      closeBreak(); day.finishedAt = time; break;
    case 'resume':
      if (!day.finishedAt) throw new FocusError('This day is already open.');
      day.finishedAt = null; break;
    case 'task-add':
      if (command.boardTaskId && day.tasks.some(t => t.boardTaskId === command.boardTaskId)) throw new FocusError('This board task is already planned for this workday.');
      day.tasks.push({ id: crypto.randomUUID(), title: command.title, done: false, ...(command.boardTaskId ? { boardTaskId: command.boardTaskId } : {}) }); break;
    case 'task-edit': {
      const task = day.tasks.find(t => t.id === command.id); if (!task) throw new FocusError('Task not found.');
      Object.assign(task, { title: command.title, done: command.done }); break;
    }
    case 'task-remove':
      day.tasks = day.tasks.filter(t => t.id !== command.id);
      day.sessions.forEach(s => { s.taskIds = s.taskIds.filter(id => id !== command.id); }); break;
    case 'task-move': {
      const index = day.tasks.findIndex(t => t.id === command.id), to = index + (command.direction === 'up' ? -1 : 1);
      if (index >= 0 && to >= 0 && to < day.tasks.length) [day.tasks[index], day.tasks[to]] = [day.tasks[to], day.tasks[index]];
      break;
    }
    case 'session-edit': {
      const entry = day.sessions.find(s => s.id === command.id && s.endedAt);
      if (!entry) throw new FocusError('Completed session not found.');
      Object.assign(entry, { title: command.title, note: command.note, taskIds: taskIds(command.taskIds) }); break;
    }
    case 'time-edit': {
      if (!day.finishedAt) throw new FocusError('Finish your day before reviewing session times.');
      const entry = day.sessions.find(s => s.id === command.id && s.endedAt);
      if (!entry) throw new FocusError('Completed session not found.');
      entry.secondsOverride = command.seconds; break;
    }
    case 'reflection':
      if (!day.finishedAt) throw new FocusError('Finish your day to write its review.');
      day.reflection = command.note; break;
    case 'next-tasks':
      if (!day.finishedAt) throw new FocusError('Finish your day to plan the next workday.');
      day.nextTaskTitles = command.titles; break;
    case 'goals':
      if (session || rest && now.getTime() < Date.parse(rest.dueAt)) throw new FocusError('Finish your session or break before changing preferences.');
      // A day's goal is a snapshot; changes affect future days once work has begun.
      if (!day.sessions.length) day.goal = command.goal;
      day.goal.breakMinutes = command.goal.breakMinutes; day.goal.sound = command.goal.sound;
      break;
  }
  day.revision++;
  return focusDaySchema.parse(day);
}

// Only this projection leaves the server during the day. Completed durations and totals never do.
export function focusDayView(day: FocusDay, now = new Date()) {
  const session = activeFocus(day), rest = activeBreak(day), last = day.sessions.filter(s => s.endedAt).at(-1);
  return {
    date: day.date, timezone: day.timezone, revision: day.revision, finished: Boolean(day.finishedAt), tasks: day.tasks,
    active: session ? { kind: 'focus' as const, id: session.id, title: session.objective } : rest ? { kind: 'break' as const, id: rest.id, dueAt: rest.dueAt, notify: rest.reminderMuted !== true } : null,
    latest: !day.finishedAt && last ? { id: last.id, title: last.title, note: last.note, taskIds: last.taskIds } : null,
    nextTaskTitles: day.finishedAt ? day.nextTaskTitles ?? [] : [],
    summary: day.finishedAt ? focusSummary(day) : null,
    serverNow: now.toISOString(),
  };
}
export function focusSummary(day: FocusDay) {
  const focusSeconds = day.sessions.reduce((sum, s) => sum + sessionSeconds(s), 0), restSeconds = day.breaks.reduce((sum, b) => sum + breakSeconds(b), 0);
  const timeline = [...day.sessions.map(s => ({ id: s.id, kind: 'focus' as const, at: s.startedAt, title: s.title, note: s.note, taskIds: s.taskIds, seconds: sessionSeconds(s) })), ...day.breaks.map(b => ({ id: b.id, kind: 'break' as const, at: b.startedAt, title: 'Break', note: '', taskIds: [] as string[], seconds: breakSeconds(b) }))].sort((a, b) => a.at.localeCompare(b.at));
  return { date: day.date, timezone: day.timezone, focusSeconds, breakSeconds: restSeconds, sessions: day.sessions.length, reflection: day.reflection, goal: day.goal, tasks: day.tasks, timeline };
}
export type FocusSummary = ReturnType<typeof focusSummary>;
export type FocusView = ReturnType<typeof focusDayView>;
export type FocusPayload = { today: string; day: FocusView; preferences: FocusGoal; history: FocusSummary[] | null };

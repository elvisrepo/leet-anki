import { z } from 'zod';
export const TASK_STATUSES = ['backlog', 'ready', 'in_progress', 'done'] as const;
export const TASK_LABELS = { backlog: 'Backlog', ready: 'Ready', in_progress: 'In progress', done: 'Done' };
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const PROJECT_STATUSES = ['planned', 'active', 'done'] as const;
const id = z.uuid(), title = z.string().trim().min(1).max(200), description = z.string().max(10000);
export function planningHref(value: string): string | null {
  if (!value || value.length > 2000 || /[\x00-\x20\\]/.test(value)) return null;
  try {
    const local = /^\/(?:notes|study|problems|journal|cards|focus|board)(?:\/|\?|#|$)/;
    if (value.startsWith('/')) { const target = new URL(value, 'https://leetanki.invalid'); return target.origin === 'https://leetanki.invalid' && local.test(target.pathname) ? target.pathname + target.search + target.hash : null; }
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && local.test(url.pathname)) return url.pathname + url.search + url.hash;
    return url.href;
  } catch { return null; }
}
const linkSchema = z.object({ id, label: title, href: z.string().refine(value => planningHref(value) !== null, 'Use an app link or an HTTP(S) address.') });
const checklistSchema = z.object({ id, text: title, done: z.boolean() });
const projectFields = { title, description, status: z.enum(PROJECT_STATUSES), targetDate: z.iso.date().nullable() };
const taskFields = { title, description, status: z.enum(TASK_STATUSES), priority: z.enum(PRIORITIES), dueDate: z.iso.date().nullable(), projectId: id.nullable(), parentId: id.nullable(), checklist: z.array(checklistSchema).max(100), links: z.array(linkSchema).max(30) };
export const projectSchema = z.object({ id, ...projectFields, archived: z.boolean(), version: z.number().int().min(1) });
export const planningTaskSchema = z.object({ id, ...taskFields, archived: z.boolean(), version: z.number().int().min(1), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() });
export const planningBoardSchema = z.object({ revision: z.number().int().min(0), projects: z.array(projectSchema).max(200), tasks: z.array(planningTaskSchema).max(5000) }).superRefine((board, ctx) => {
  const ids = [...board.projects.map(p => p.id), ...board.tasks.map(t => t.id)];
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Duplicate board record.' });
  const tasks = new Map(board.tasks.map(t => [t.id, t])), projects = new Set(board.projects.map(p => p.id));
  for (const task of board.tasks) {
    if (task.projectId && !projects.has(task.projectId)) ctx.addIssue({ code: 'custom', message: 'Project not found.' });
    const seen = new Set([task.id]); let ancestor = task.parentId;
    while (ancestor) {
      const parent = tasks.get(ancestor);
      if (!parent || parent.projectId !== task.projectId || seen.has(ancestor)) { ctx.addIssue({ code: 'custom', message: 'Invalid parent task or circular subtasks.' }); break; }
      seen.add(ancestor); ancestor = parent.parentId;
    }
    if (new Set(task.checklist.map(c => c.id)).size !== task.checklist.length || new Set(task.links.map(c => c.id)).size !== task.links.length) ctx.addIssue({ code: 'custom', message: 'Duplicate checklist or link.' });
  }
});
export type PlanningBoard = z.infer<typeof planningBoardSchema>;
export type PlanningTask = z.infer<typeof planningTaskSchema>;
export type PlanningProject = z.infer<typeof projectSchema>;
export const planningCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('task-save'), id: id.nullable(), expectedVersion: z.number().int().min(0), ...taskFields }),
  z.object({ type: z.literal('project-save'), id: id.nullable(), expectedVersion: z.number().int().min(0), ...projectFields }),
  z.object({ type: z.literal('task-move'), id, status: z.enum(TASK_STATUSES), beforeId: id.nullable() }),
  z.object({ type: z.literal('task-archive'), id, archived: z.boolean() }),
  z.object({ type: z.literal('project-archive'), id, archived: z.boolean() }),
]);
export type PlanningCommand = z.infer<typeof planningCommandSchema>;
export class PlanningError extends Error {}
export class PlanningConflict extends PlanningError {}
export const emptyPlanningBoard = (): PlanningBoard => ({ revision: 0, projects: [], tasks: [] });
export const taskArchived = (board: PlanningBoard, task: PlanningTask) => task.archived || Boolean(board.projects.find(p => p.id === task.projectId)?.archived);
function descendants(board: PlanningBoard, id: string): Set<string> {
  const ids = new Set([id]); let found = true;
  while (found) { found = false; for (const t of board.tasks) if (t.parentId && ids.has(t.parentId) && !ids.has(t.id)) { ids.add(t.id); found = true; } }
  return ids;
}
export function changePlanningBoard(original: PlanningBoard, input: PlanningCommand, now = new Date()): PlanningBoard {
  const board = structuredClone(original), time = now.toISOString();
  switch (input.type) {
    case 'project-save': {
      const { type: _type, expectedVersion, id, ...fields } = input; void _type;
      if (id) { const p = board.projects.find(p => p.id === id); if (!p) throw new PlanningError('Project not found.'); if (p.version !== expectedVersion) throw new PlanningConflict('This project changed. Close and reopen the editor to load the saved version. Your draft is still here.'); Object.assign(p, fields, { version: p.version + 1 }); }
      else board.projects.push({ ...fields, id: crypto.randomUUID(), version: 1, archived: false });
      break;
    }
    case 'task-save': {
      const { type: _type, expectedVersion, id, ...fields } = input; void _type;
      const old = id ? board.tasks.find(t => t.id === id) : null;
      if (id && !old) throw new PlanningError('Task not found.');
      if (old && old.version !== expectedVersion) throw new PlanningConflict('This task changed. Close and reopen the editor to load the saved version. Your draft is still here.');
      const project = fields.projectId ? board.projects.find(p => p.id === fields.projectId) : null;
      if (fields.projectId && (!project || project.archived && fields.projectId !== old?.projectId)) throw new PlanningError('Choose an available project.');
      if (fields.parentId) {
        const parent = board.tasks.find(t => t.id === fields.parentId);
        if (!parent || taskArchived(board, parent) || parent.projectId !== fields.projectId || id && descendants(board, id).has(parent.id)) throw new PlanningError('Choose a parent in the same project, outside this task’s subtasks.');
      }
      fields.links = fields.links.map(link => ({ ...link, href: planningHref(link.href)! }));
      if (old) {
        const childIds = descendants(board, old.id);
        if (old.projectId !== fields.projectId) for (const child of board.tasks.filter(t => t.id !== old.id && childIds.has(t.id))) { child.projectId = fields.projectId; child.updatedAt = time; child.version++; }
        Object.assign(old, fields, { updatedAt: time, version: old.version + 1 });
      } else board.tasks.push({ ...fields, id: crypto.randomUUID(), archived: false, version: 1, createdAt: time, updatedAt: time });
      break;
    }
    case 'task-move': {
      const task = board.tasks.find(t => t.id === input.id);
      if (!task || taskArchived(board, task)) throw new PlanningError('Task is unavailable. Restore it before moving it.');
      const before = input.beforeId ? board.tasks.find(t => t.id === input.beforeId && t.id !== task.id) : null;
      if (input.beforeId && (!before || before.status !== input.status || taskArchived(board, before))) throw new PlanningConflict('The destination changed. Try moving the card again.');
      task.status = input.status; task.updatedAt = time; task.version++;
      board.tasks = board.tasks.filter(t => t.id !== task.id);
      board.tasks.splice(before ? board.tasks.findIndex(t => t.id === before.id) : board.tasks.length, 0, task); break;
    }
    case 'task-archive': {
      const task = board.tasks.find(t => t.id === input.id);
      if (!task) throw new PlanningError('Task not found.');
      if (!input.archived && (board.projects.some(p => p.id === task.projectId && p.archived) || board.tasks.some(t => t.id === task.parentId && t.archived))) throw new PlanningError('Restore the parent task or project first.');
      const ids = descendants(board, input.id);
      for (const t of board.tasks) if (ids.has(t.id)) { t.archived = input.archived; t.updatedAt = time; t.version++; }
      break;
    }
    case 'project-archive': {
      const project = board.projects.find(p => p.id === input.id); if (!project) throw new PlanningError('Project not found.');
      project.archived = input.archived; project.version++; break;
    }
  }
  board.revision++;
  return planningBoardSchema.parse(board);
}

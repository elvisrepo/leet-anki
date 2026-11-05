import { describe, expect, it } from 'vitest';
import { changePlanningBoard, emptyPlanningBoard, planningBoardSchema, planningHref, taskArchived, type PlanningCommand, type PlanningBoard } from '../lib/planning/model';
const task = (title: string, projectId: string | null = null, parentId: string | null = null): PlanningCommand => ({ type: 'task-save', id: null, expectedVersion: 0, title, projectId, parentId, description: '', status: 'backlog', priority: 'normal', dueDate: null, checklist: [], links: [] });
const project = (title: string): PlanningCommand => ({ type: 'project-save', id: null, expectedVersion: 0, title, description: '', status: 'planned', targetDate: null });
describe('Planning board', () => {
  it('moves cards between columns and reorders them without changing identity or project', () => {
    let board = changePlanningBoard(emptyPlanningBoard(), task('First'));
    board = changePlanningBoard(board, task('Second'));
    const [a, b] = board.tasks;
    board = changePlanningBoard(board, { type: 'task-move', id: b.id, status: 'backlog', beforeId: a.id });
    expect(board.tasks.map(t => t.id)).toEqual([b.id, a.id]);
    board = changePlanningBoard(board, { type: 'task-move', id: a.id, status: 'in_progress', beforeId: null });
    expect(board.tasks.at(-1)).toMatchObject({ id: a.id, status: 'in_progress', projectId: null });
    expect(() => changePlanningBoard(board, { type: 'task-save', ...a, expectedVersion: a.version })).toThrow('changed');
  });
  it('keeps nested tasks together, rejects cycles and restores archives', () => {
    let board = changePlanningBoard(emptyPlanningBoard(), project('Learn consensus'));
    board = changePlanningBoard(board, project('Build consensus'));
    const [p, q] = board.projects;
    board = changePlanningBoard(board, task('Parent', p.id)); const root = board.tasks[0];
    board = changePlanningBoard(board, task('Child', p.id, root.id)); const child = board.tasks[1];
    board = changePlanningBoard(board, task('Grandchild', p.id, child.id));
    expect(() => changePlanningBoard(board, { type: 'task-save', ...root, parentId: child.id, expectedVersion: root.version })).toThrow('parent');
    board = changePlanningBoard(board, { type: 'task-save', ...root, projectId: q.id, expectedVersion: root.version });
    expect(board.tasks.every(t => t.projectId === q.id)).toBe(true);
    expect(board.tasks[0].status).toBe('backlog');
    board = changePlanningBoard(board, { type: 'task-archive', id: root.id, archived: true });
    expect(board.tasks.every(t => t.archived)).toBe(true);
    expect(() => changePlanningBoard(board, { type: 'task-archive', id: child.id, archived: false })).toThrow('parent');
    board = changePlanningBoard(board, { type: 'task-archive', id: root.id, archived: false });
    expect(board.tasks.every(t => !t.archived)).toBe(true);
    board = changePlanningBoard(board, { type: 'project-archive', id: q.id, archived: true });
    expect(taskArchived(board, board.tasks[0])).toBe(true);
    expect(() => changePlanningBoard(board, { type: 'task-move', id: root.id, status: 'done', beforeId: null })).toThrow('Restore');
    board = changePlanningBoard(board, { type: 'project-archive', id: q.id, archived: false });
    expect(taskArchived(board, board.tasks[0])).toBe(false);
  });
  it('validates backups, stable internal links and safe external links', () => {
    expect(planningHref('http://localhost:3000/notes/abc?block=one#text')).toBe('/notes/abc?block=one#text');
    expect(planningHref('/notes/../api/export')).toBeNull();
    for (const bad of ['javascript:alert(1)', 'file:///tmp/data', '//example.com', '/api/export', 'https://user:password@example.com']) expect(planningHref(bad)).toBeNull();
    expect(planningHref('https://example.com/learn')).toBe('https://example.com/learn');
    const board = changePlanningBoard(emptyPlanningBoard(), task('Keep me'));
    expect(planningBoardSchema.safeParse(board).success).toBe(true);
    const invalid: PlanningBoard = { ...board, tasks: [...board.tasks, board.tasks[0]] };
    expect(planningBoardSchema.safeParse(invalid).success).toBe(false);
    expect(planningBoardSchema.safeParse({ ...board, tasks: [{ ...board.tasks[0], projectId: crypto.randomUUID() }] }).success).toBe(false);
  });
});

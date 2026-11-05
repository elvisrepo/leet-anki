import { expect, it } from 'vitest';
import type { PlanningCommand } from '../lib/planning/model';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('persists Board edits, links Focus tasks without exposing time, rejects stale edits and restores backups', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { settings, planningBoards, focusWorkdays, focusPreferences } = await import('../lib/db/schema');
  const { planningState } = await import('../lib/planning/storage');
  const { focusState } = await import('../lib/focus/storage');
  const { getExportPayload, applyImportPayload } = await import('../lib/queries');
  const { validateExport } = await import('../lib/backup');
  try {
    await db.insert(settings).values({ id: 1, timezone: 'Europe/Tirane' }).onConflictDoNothing();
    let current = await planningState();
    const run = async (command: PlanningCommand) => { current = await planningState({ revision: current.board.revision, command }); };
    await run({ type: 'project-save', id: null, expectedVersion: 0, title: 'Distributed systems', description: 'Understand consensus', status: 'active', targetDate: '2027-01-31' });
    const project = current.board.projects[0];
    await run({ type: 'task-save', id: null, expectedVersion: 0, title: 'Read Raft', description: 'Trace an election', status: 'ready', priority: 'high', dueDate: null, projectId: project.id, parentId: null, checklist: [{ id: crypto.randomUUID(), text: 'Read introduction', done: false }], links: [{ id: crypto.randomUUID(), label: 'Notes', href: '/notes/raft' }] });
    const task = current.board.tasks[0], staleRevision = current.board.revision;
    let focus = await focusState();
    const plan = { date: focus.day.date, revision: focus.day.revision, command: { type: 'task-add', title: 'Client snapshot', boardTaskId: task.id } };
    const race = await Promise.allSettled([focusState(plan), focusState(plan)]);
    expect(race.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    focus = await focusState();
    expect(focus.day.tasks).toEqual([expect.objectContaining({ title: 'Read Raft', boardTaskId: task.id, done: false })]); expect(focus.history).toBeNull();
    focus = await focusState({ date: focus.day.date, revision: focus.day.revision, command: { type: 'start', objective: 'Understand election safety', taskIds: [focus.day.tasks[0].id] } });
    focus = await focusState({ date: focus.day.date, revision: focus.day.revision, command: { type: 'end' } });
    expect((await planningState()).board.tasks[0].status).toBe('ready');
    focus = await focusState({ date: focus.day.date, revision: focus.day.revision, command: { type: 'task-edit', id: focus.day.tasks[0].id, title: 'My daily wording', done: true } });
    current = await planningState(); expect(current.board.tasks[0].status).toBe('done'); expect(current.board.tasks[0].title).toBe('Read Raft'); expect(focus.day.summary).toBeNull();
    await expect(planningState({ revision: staleRevision, command: { type: 'task-move', id: task.id, status: 'backlog', beforeId: null } })).rejects.toThrow('changed');
    await run({ type: 'task-move', id: task.id, status: 'in_progress', beforeId: null });
    focus = await focusState(); expect(focus.day.tasks[0].done).toBe(false);
    await expect(run({ type: 'task-save', ...task, expectedVersion: task.version, title: 'Stale edit' })).rejects.toThrow('changed');
    focus = await focusState({ date: focus.day.date, revision: focus.day.revision, command: { type: 'task-edit', id: focus.day.tasks[0].id, title: 'My daily wording', done: true } });
    focus = await focusState({ date: focus.day.date, revision: focus.day.revision, command: { type: 'finish' } });
    current = await planningState();
    await run({ type: 'task-move', id: task.id, status: 'ready', beforeId: null });
    expect((await focusState()).day.tasks[0].done).toBe(true); // historical snapshot stays complete
    const backup = await getExportPayload(); expect(validateExport(backup).ok).toBe(true); expect(backup.planning?.tasks[0].id).toBe(task.id);
    await run({ type: 'task-archive', id: task.id, archived: true });
    await applyImportPayload(backup);
    current = await planningState(); expect(current.board.tasks[0]).toMatchObject({ id: task.id, archived: false, status: 'ready' });
    expect((await focusState()).day.tasks[0].boardTaskId).toBe(task.id);
    const resumed = await focusState({ date: focus.day.date, revision: focus.day.revision, command: { type: 'resume' } });
    expect(resumed.day.summary).toBeNull(); expect(resumed.day.tasks[0].done).toBe(false);
  } finally { await db.delete(planningBoards); await db.delete(focusWorkdays); await db.delete(focusPreferences); await closeDb(); }
}, 30000);

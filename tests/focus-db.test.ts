import { expect, it } from 'vitest';
import type { FocusCommand, FocusPayload } from '../lib/focus/model';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB)('persists sessions, gates statistics, serializes races, carries overnight work and round-trips backups', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { focusState } = await import('../lib/focus/storage');
  const { settings } = await import('../lib/db/schema');
  const { getExportPayload, applyImportPayload } = await import('../lib/queries');
  const { validateExport } = await import('../lib/backup');
  try {
    await db.insert(settings).values({ id: 1, timezone: 'Europe/Tirane' }).onConflictDoUpdate({ target: settings.id, set: { timezone: 'Europe/Tirane' } });
    const morning = new Date('2026-11-05T08:00:00.000Z');
    let state = await focusState(undefined, morning);
    const run = async (command: FocusCommand, now = morning) => { state = await focusState({ date: state.day.date, revision: state.day.revision, command }, now); return state; };
    expect(state.day.date).toBe('2026-11-05'); expect(state.history).toBeNull();
    await run({ type: 'goals', goal: { mode: 'time', target: 4, workingDays: [1, 2, 3, 4, 5], breakMinutes: 10, sound: false } });
    await run({ type: 'task-add', title: 'Read' });
    const request = { date: state.day.date, revision: state.day.revision, command: { type: 'start', objective: 'Read paper', taskIds: [state.day.tasks[0].id] } };
    const race = await Promise.allSettled([focusState(request, morning), focusState(request, morning)]);
    expect(race.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    state = (race.find(r => r.status === 'fulfilled') as PromiseFulfilledResult<FocusPayload>).value;
    expect(state.day.active?.kind).toBe('focus'); expect(state.history).toBeNull();
    await run({ type: 'end' }, new Date('2026-11-05T08:42:00Z'));
    expect(state.day.active?.kind).toBe('break'); expect(state.day.summary).toBeNull();
    const endedId = state.day.latest!.id;
    await run({ type: 'session-edit', id: endedId, title: 'Consensus notes', note: 'Understood quorum', taskIds: state.day.tasks.map(t => t.id) }, new Date('2026-11-05T08:43:00Z'));
    expect((await focusState(undefined, new Date('2026-11-05T09:00:00Z'))).day.latest?.note).toBe('Understood quorum');
    await run({ type: 'start', objective: 'Build', taskIds: [] }, new Date('2026-11-05T09:00:00Z'));
    state = await focusState(undefined, new Date('2026-11-06T08:00:00Z'));
    expect(state.day.date).toBe('2026-11-05'); expect(state.history).toBeNull();
    await run({ type: 'finish' }, new Date('2026-11-06T08:00:00Z'));
    expect(state.day.summary).toMatchObject({ sessions: 2, breakSeconds: 18 * 60 }); expect(state.history).toHaveLength(1);
    const activeId = state.day.summary!.timeline.filter(t => t.kind === 'focus')[1].id;
    await run({ type: 'time-edit', id: activeId, seconds: 1200 }, new Date('2026-11-06T08:00:00Z'));
    expect(state.day.summary?.focusSeconds).toBe(42 * 60 + 1200);
    await run({ type: 'reflection', note: 'Made useful progress' }, new Date('2026-11-06T08:00:00Z'));
    await run({ type: 'next-tasks', titles: [' Review notes ', 'Sketch the API'] }, new Date('2026-11-06T08:00:00Z'));
    expect(state.day.tasks.map(task => task.title)).toEqual(['Read']);
    const backup = await getExportPayload();
    expect(validateExport(backup).ok).toBe(true);
    expect(backup.focus?.days[0].nextTaskTitles).toEqual(['Review notes', 'Sketch the API']);
    const nextWorkday = new Date('2026-11-09T08:00:00Z');
    state = await focusState(undefined, nextWorkday);
    expect(state.day.nextTaskTitles).toEqual(['Review notes', 'Sketch the API']);
    await run({ type: 'new-day' }, nextWorkday);
    expect(state.day.date).toBe('2026-11-09');
    expect(state.history).toBeNull();
    expect(state.day.tasks.map(({ title, done }) => ({ title, done }))).toEqual([
      { title: 'Review notes', done: false },
      { title: 'Sketch the API', done: false },
    ]);
    expect(state.day.nextTaskTitles).toEqual([]);
    const stale = { date: state.day.date, revision: state.day.revision, command: { type: 'finish' } };
    await run({ type: 'task-add', title: 'New work' }, nextWorkday);
    await expect(focusState(stale, nextWorkday)).rejects.toThrow('another view');
    await applyImportPayload(backup);
    const restored = await focusState(undefined, new Date('2026-11-05T12:00:00Z'));
    expect(restored.day.summary?.reflection).toBe('Made useful progress'); expect(restored.day.summary?.focusSeconds).toBe(42 * 60 + 1200);
    expect(restored.day.nextTaskTitles).toEqual(['Review notes', 'Sketch the API']);
  } finally { await closeDb(); }
}, 30000);

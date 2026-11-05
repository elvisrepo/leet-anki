import { sameFocusOrigin } from '../lib/focus/http';
import { describe, expect, it } from 'vitest';
import { activeBreak, activeFocus, changeFocusDay, DEFAULT_FOCUS_GOAL, focusDayView, focusSummary, newFocusDay } from '../lib/focus/model';
import { focusPeriod } from '../lib/focus/stats';
import { focusBackupSchema } from '../lib/focus/backup';
const at = (clock: string) => new Date(`2026-11-05T${clock}:00.000Z`);
const draft = () => newFocusDay('2026-11-05', 'Europe/Tirane', DEFAULT_FOCUS_GOAL);
describe('Focus workday', () => {
  it('keeps completed times, counts and history out of the daytime projection', () => {
    let day = changeFocusDay(draft(), { type: 'start', objective: 'Understand consensus', taskIds: [] }, at('09:00'));
    expect(() => changeFocusDay(day, { type: 'start', objective: 'Duplicate', taskIds: [] }, at('09:01'))).toThrow('already running');
    expect(focusDayView(day).active).toEqual({ kind: 'focus', id: day.sessions[0].id, title: 'Understand consensus' });
    day = changeFocusDay(day, { type: 'end' }, at('09:42'));
    const projected = focusDayView(day, at('09:43'));
    expect(projected.summary).toBeNull();
    expect(projected.latest).toEqual({ id: day.sessions[0].id, title: 'Understand consensus', note: '', taskIds: [] });
    expect(JSON.stringify(projected)).not.toMatch(/startedAt|endedAt|focusSeconds|breakSeconds|secondsOverride/);
    expect(activeBreak(day)?.dueAt).toBe(at('09:52').toISOString());
    expect(() => changeFocusDay(day, { type: 'start', objective: 'Too early', taskIds: [] }, at('09:45'))).toThrow('Finish your break');
    day = changeFocusDay(day, { type: 'start', objective: 'Build prototype', taskIds: [] }, at('10:00'));
    expect(day.breaks[0].endedAt).toBe(at('10:00').toISOString());
    day = changeFocusDay(day, { type: 'finish' }, at('10:25'));
    expect(focusDayView(day).summary).toMatchObject({ focusSeconds: 67 * 60, breakSeconds: 18 * 60, sessions: 2 });
    day = changeFocusDay(day, { type: 'resume' }, at('11:00'));
    expect(focusDayView(day).summary).toBeNull(); expect(activeFocus(day)).toBeUndefined();
  });
  it('supports early and extended breaks, independent tasks, and accomplishment notes', () => {
    let day = changeFocusDay(draft(), { type: 'task-add', title: 'Planned reading' });
    const taskId = day.tasks[0].id;
    day = changeFocusDay(day, { type: 'start', objective: 'Read', taskIds: [taskId] }, at('09:00'));
    day = changeFocusDay(day, { type: 'end' }, at('09:10'));
    day = changeFocusDay(day, { type: 'session-edit', id: day.sessions[0].id, title: 'Fixed an unrelated bug', note: 'Removed a race', taskIds: [] }, at('09:11'));
    expect(day.tasks[0].done).toBe(false); expect(day.sessions[0].objective).toBe('Read');
    day = changeFocusDay(day, { type: 'break-set', minutes: 20 }, at('09:11'));
    expect(activeBreak(day)?.dueAt).toBe(at('09:31').toISOString());
    day = changeFocusDay(day, { type: 'break-end' }, at('09:15'));
    expect(activeBreak(day)?.endedAt).toBeNull();
    expect(focusDayView(day).active).toMatchObject({ kind: 'break', notify: false });
    day = changeFocusDay(day, { type: 'finish' }, at('09:16'));
    day = changeFocusDay(day, { type: 'time-edit', id: day.sessions[0].id, seconds: 120 });
    day = changeFocusDay(day, { type: 'reflection', note: 'Shipped the fix' });
    expect(focusSummary(day)).toMatchObject({ focusSeconds: 120, breakSeconds: 360, reflection: 'Shipped the fix' });
    expect(focusBackupSchema.safeParse({ preferences: DEFAULT_FOCUS_GOAL, days: [day] }).success).toBe(true);
    expect(focusBackupSchema.safeParse({ preferences: DEFAULT_FOCUS_GOAL, days: [day, day] }).success).toBe(false);
  });
  it('counts zero-work planned days in averages without including future days', () => {
    let day = changeFocusDay(draft(), { type: 'start', objective: 'Work', taskIds: [] }, at('09:00'));
    day = changeFocusDay(day, { type: 'finish' }, at('10:00'));
    const result = focusPeriod([focusSummary(day)], '2026-11-02', '2026-11-05', DEFAULT_FOCUS_GOAL);
    expect(result.workingDays).toBe(4); expect(result.averageSeconds).toBe(900); expect(result.averageSessions).toBe(0.25);
  });
});

it('validates browser origins against the original Host, including Next-normalized loopback URLs', () => {
  const request = (origin: string, host: string) => new Request('http://localhost:3356/api/focus', { headers: { origin, host } });
  expect(sameFocusOrigin(request('http://127.0.0.1:3356', '127.0.0.1:3356'))).toBe(true);
  expect(sameFocusOrigin(request('http://localhost:3356', 'localhost:3356'))).toBe(true);
  expect(sameFocusOrigin(request('https://example.com', 'localhost:3356'))).toBe(false);
  expect(sameFocusOrigin(request('http://localhost:3357', 'localhost:3356'))).toBe(false);
  expect(sameFocusOrigin(request('null', 'localhost:3356'))).toBe(false);
});

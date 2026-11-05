import { z } from 'zod';
import { focusDaySchema, focusGoalSchema } from './model';
export const focusBackupSchema = z.object({
  preferences: focusGoalSchema,
  days: z.array(focusDaySchema).max(50000),
}).superRefine((backup, ctx) => {
  const dates = new Set<string>(); let open = 0;
  for (const day of backup.days) {
    if (dates.has(day.date)) ctx.addIssue({ code: 'custom', message: 'Duplicate focus workday.' });
    dates.add(day.date); if (!day.finishedAt) open++;
    try { new Intl.DateTimeFormat('en', { timeZone: day.timezone }); } catch { ctx.addIssue({ code: 'custom', message: 'Invalid focus timezone.' }); }
    const ids = [...day.sessions.map(s => s.id), ...day.breaks.map(b => b.id), ...day.tasks.map(t => t.id)];
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Duplicate focus entry.' });
    if (day.sessions.filter(s => !s.endedAt).length + day.breaks.filter(b => !b.endedAt).length > 1) ctx.addIssue({ code: 'custom', message: 'Multiple active focus intervals.' });
    if (day.finishedAt && (day.sessions.some(s => !s.endedAt) || day.breaks.some(b => !b.endedAt))) ctx.addIssue({ code: 'custom', message: 'Finished focus day contains a running interval.' });
    for (const s of day.sessions) if (s.endedAt && s.endedAt < s.startedAt || s.taskIds.some(id => !day.tasks.some(t => t.id === id))) ctx.addIssue({ code: 'custom', message: 'Invalid focus session.' });
    for (const b of day.breaks) if (!day.sessions.some(s => s.id === b.sessionId && s.endedAt) || b.dueAt < b.startedAt || b.endedAt && (b.endedAt < b.startedAt || b.endedAt > b.dueAt)) ctx.addIssue({ code: 'custom', message: 'Invalid focus break.' });
  }
  if (open > 1) ctx.addIssue({ code: 'custom', message: 'Only one focus workday can be unfinished.' });
});
export type FocusBackup = z.infer<typeof focusBackupSchema>;

import { spawn } from 'node:child_process';
import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_FOCUS_BROWSER)('provides the complete Focus workflow in a real browser', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { focusWorkdays, settings } = await import('../lib/db/schema');
  const { newFocusDay, changeFocusDay, DEFAULT_FOCUS_GOAL } = await import('../lib/focus/model');
  const { todayInTz } = await import('../lib/dates');
  try {
    await db.insert(settings).values({ id: 1, timezone: 'Europe/Tirane' }).onConflictDoNothing();
    let day = newFocusDay(todayInTz('Europe/Tirane'), 'Europe/Tirane', DEFAULT_FOCUS_GOAL);
    day = changeFocusDay(day, { type: 'start', objective: 'Earlier reading', taskIds: [] }, new Date(Date.now() - 36 * 60000));
    day = changeFocusDay(day, { type: 'end' }, new Date(Date.now() - 11 * 60000));
    await db.insert(focusWorkdays).values({ date: day.date, data: day });
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/check-focus.mjs'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', value => { output += value; process.stdout.write(value); }); child.stderr.on('data', value => { output += value; process.stderr.write(value); });
      const timeout = setTimeout(() => child.kill('SIGTERM'), 120000);
      child.once('error', reject); child.once('exit', code => { clearTimeout(timeout); if (code === 0) resolve(output); else reject(new Error(output)); });
    });
    expect(output).toContain('Focus browser checks passed');
  } finally { await closeDb(); }
}, 140000);

import { spawn } from 'node:child_process';
import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_BOARD_BROWSER)('supports the Board workflow and Focus links in a real browser', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { knowledgeNotes, settings } = await import('../lib/db/schema');
  try {
    await db.insert(settings).values({ id: 1, timezone: 'Europe/Tirane' }).onConflictDoNothing();
    const id = crypto.randomUUID(); await db.insert(knowledgeNotes).values({ id, title: 'Authentication notes', blocks: [] });
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/check-board.mjs'], { env: { ...process.env, BOARD_NOTE: id }, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', value => { output += value; process.stdout.write(value); }); child.stderr.on('data', value => { output += value; process.stderr.write(value); });
      const timeout = setTimeout(() => child.kill('SIGTERM'), 120000);
      child.once('error', reject); child.once('exit', code => { clearTimeout(timeout); if (code === 0) resolve(output); else reject(new Error(output)); });
    });
    expect(output).toContain('Board browser checks passed');
  } finally { await closeDb(); }
}, 140000);

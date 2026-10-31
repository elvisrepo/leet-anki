import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_NOTEBOOK_CONTAINERS_NATIVE)('Notebook containers native UI in a disposable database', () => {
  it('saves, folds and unwraps nested content without losing text', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyUnits } = await import('../lib/db/schema');
    const { createStudyResource, getStudyUnit } = await import('../lib/study-queries');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-notebook-containers-'));
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Notebook containers fixture' });
      await db.update(studyUnits).set({ blocks: [{ id: 'colors', type: 'text', text: 'Reason **carefully**.\n\nA second paragraph.' }] }).where(eq(studyUnits.id, topic.unitId));
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'notebook-containers', LEETANKI_NOTEBOOK_CONTAINERS_FIXTURE: topic.id }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '', errors = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { errors += value; });
        const timer = setTimeout(() => child.kill('SIGTERM'), 70000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(`${output}\n${errors}`)); });
      });
      expect(output).toContain('DESKTOP_NOTEBOOK_CONTAINERS_SMOKE_OK');
      const blocks = (await getStudyUnit(topic.unitId))!.blocks;
      expect(blocks[0].type === 'text' && blocks[0].text).toContain('Reason **carefully**.');
      expect(blocks[0].type === 'text' && blocks[0].text).toContain('A second paragraph.');
      expect(blocks[0].type === 'text' && blocks[0].text).not.toContain('[!');
    } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 90000);
});

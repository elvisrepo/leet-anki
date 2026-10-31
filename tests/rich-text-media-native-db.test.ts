import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_RICH_TEXT_MEDIA_NATIVE)('Rich text media native UI in a disposable database', () => {
  it('pastes and drops inline images, waits on save, and inserts specialized blocks with slash commands', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyUnits } = await import('../lib/db/schema');
    const { createStudyResource, getStudyUnit } = await import('../lib/study-queries');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-rich-text-media-'));
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Rich text media fixture' });
      await db.update(studyUnits).set({ blocks: [{ id: 'colors', type: 'text', text: 'Before after' }] }).where(eq(studyUnits.id, topic.unitId));
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'rich-text-media', LEETANKI_RICH_TEXT_MEDIA_FIXTURE: topic.id }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '', errors = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { errors += value; });
        const timer = setTimeout(() => child.kill('SIGTERM'), 70000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(`${output}\n${errors}`)); });
      }).catch(async error => { console.log('Rich text fixture:', (await getStudyUnit(topic.unitId))!.blocks); throw error; });
      expect(output).toContain('DESKTOP_RICH_TEXT_MEDIA_SMOKE_OK');
      const blocks = (await getStudyUnit(topic.unitId))!.blocks;
      const text = blocks[0].type === 'text' ? blocks[0].text : '';
      expect(text.replace(/!\[[^\]]*\]\(\/api\/assets\/\d+\)/g, '')).toContain('Prefix Before'); expect(text).not.toContain('/code'); expect(text).not.toContain('/drawing');
      expect(text.match(/\/api\/assets\/\d+/g)).toHaveLength(2);
      expect(blocks.slice(1).map(block => block.type).sort()).toEqual(['board', 'code']);
    } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 90000);
});

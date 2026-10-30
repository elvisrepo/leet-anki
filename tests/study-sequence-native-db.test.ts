import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_STUDY_SEQUENCE_NATIVE)('Study sequence native UI in a disposable database', () => {
  it('drags, continues the saved chapter, and saves edits before Next', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources, studyUnits } = await import('../lib/db/schema');
    const { createStudyResource, editStudyUnit, getStudyUnit } = await import('../lib/study-queries');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-study-sequence-'));
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Study sequence fixture' });
      const a = await createStudyResource({ kind: 'external', title: 'A · First lesson', sourceUrl: 'https://example.com/a', topicId: topic.id });
      const b = await createStudyResource({ kind: 'external', title: 'B · Second lesson', sourceUrl: 'https://example.com/b', topicId: topic.id });
      const c = await createStudyResource({ kind: 'external', title: 'C · Extra reading', sourceUrl: 'https://example.com/c', topicId: topic.id });
      const chapterId = await editStudyUnit(a.id, { title: 'Saved chapter', parentId: null, pageStart: null, pageEnd: null, sourceUrl: null });
      await db.update(studyUnits).set({ blocks: [{ id: 'kept', type: 'text', text: 'Original notebook' }] }).where(eq(studyUnits.id, topic.unitId));
      await db.update(studyResources).set({ lastUnitId: chapterId }).where(eq(studyResources.id, a.id));
      await db.update(studyUnits).set({ lastPage: 17, lastSeconds: 264 }).where(eq(studyUnits.id, chapterId));
      const fixture = { topicId: topic.id, a: a.id, b: b.id, c: c.id, chapterId };
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'study-sequence', LEETANKI_STUDY_SEQUENCE_FIXTURE: JSON.stringify(fixture) }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = '', errors = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { errors += value; });
        const timer = setTimeout(() => child.kill('SIGTERM'), 70000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(`${output}\n${errors}`)); });
      });
      expect(output).toContain('DESKTOP_STUDY_SEQUENCE_SMOKE_OK');
      const ordered = (await db.select().from(studyResources).where(eq(studyResources.topicId, topic.id))).sort((x, y) => x.sortOrder - y.sortOrder);
      expect(ordered.map(item => item.id)).toEqual([c.id, a.id, b.id]);
      expect(JSON.stringify((await getStudyUnit(topic.unitId))!.blocks)).toContain('Updated notebook before Next');
      expect(await getStudyUnit(chapterId)).toMatchObject({ lastPage: 17, lastSeconds: 264 });
    } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 90000);
});

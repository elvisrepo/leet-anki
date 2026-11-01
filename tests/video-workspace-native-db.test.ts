import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_VIDEO_WORKSPACE_NATIVE)('Video workspace native UI', () => {
  it('saves exact timestamps, seeks markers without reloading and completes lessons', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyUnits, recallCards } = await import('../lib/db/schema');
    const { createStudyResource, getStudyUnit } = await import('../lib/study-queries');
    const { newTextBlock } = await import('../lib/journal');
    const { newRecallSchedule } = await import('../lib/recall-scheduler');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-video-workspace-'));
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Distributed Systems' });
      const video = await createStudyResource({ kind: 'youtube', title: 'Distributed Systems: Introduction', topicId: topic.id, sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
      const next = crypto.randomUUID();
      await db.insert(studyUnits).values({ id: next, resourceId: video.id, title: 'Failure models', sortOrder: 1, sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
      await db.update(studyUnits).set({ blocks: [newTextBlock(`Nodes communicate by messages.\n\n[Lecture · 3:12](/study/${video.id}?unit=${video.unitId}&t=192&video=dQw4w9WgXcQ)`), newTextBlock('A general topic reflection.')] }).where(eq(studyUnits.id, topic.unitId));
      await db.insert(recallCards).values({ id: crypto.randomUUID(), question: 'Why distribute?', answer: 'Reliability and scale.', sourceTitle: 'Lecture', studyUnitId: video.unitId, seconds: 64, videoId: 'dQw4w9WgXcQ', schedule: newRecallSchedule(new Date()), dueAt: new Date() });
      const fixture = { video: video.id, unit: video.unitId, next };
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'video-workspace', LEETANKI_VIDEO_WORKSPACE_FIXTURE: JSON.stringify(fixture) }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { output += value; });
        const timer = setTimeout(() => child.kill('SIGTERM'), 90000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
      });
      expect(output).toContain('DESKTOP_VIDEO_WORKSPACE_SMOKE_OK');
      const notebook = (await getStudyUnit(topic.unitId))!;
      expect(notebook.blocks).toHaveLength(4);
      expect(notebook.blocks[2]).toMatchObject({ type: 'text', text: expect.stringContaining('t=202&video=dQw4w9WgXcQ') });
      expect(notebook.blocks[3]).toMatchObject({ type: 'text', text: expect.stringContaining('t=202&video=dQw4w9WgXcQ') });
      expect((await getStudyUnit(video.unitId))!.completed).toBe(true);
      expect((await getStudyUnit(video.unitId))!.blocks).toEqual([]);
    } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 110000);
});

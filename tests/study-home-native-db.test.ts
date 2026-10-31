import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_STUDY_HOME_NATIVE)('Study home native UI', () => {
  it('shows the reference layout with real data and keeps organization controls working', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyResources, studyUnits, recallCards } = await import('../lib/db/schema');
    const { createStudyResource } = await import('../lib/study-queries');
    const { newRecallSchedule } = await import('../lib/recall-scheduler');
    const { newTextBlock } = await import('../lib/journal');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-study-home-'));
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Distributed Systems', description: 'The book and the Cambridge lectures, side by side.' });
      const design = await createStudyResource({ kind: 'topic', title: 'System Design Interviews', description: 'Delivery framework, core concepts and patterns.' });
      const kotlin = await createStudyResource({ kind: 'topic', title: 'Kotlin Coroutines', description: 'Structured concurrency for the Android app.' });
      const video = await createStudyResource({ kind: 'youtube', title: 'Distributed Systems 1.1: Introduction', topicId: topic.id, sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
      const pdf = await createStudyResource({ kind: 'pdf', title: 'Designing Data-Intensive Applications', topicId: topic.id, fileName: `${crypto.randomUUID()}.pdf`, byteSize: 100 });
      await createStudyResource({ kind: 'external', title: 'Delivery framework', topicId: design.id, sourceUrl: 'https://example.com/framework' });
      await createStudyResource({ kind: 'google_docs', title: 'Interview notes', topicId: design.id, sourceUrl: 'https://docs.google.com/document/d/study-home-fixture/edit' });
      await createStudyResource({ kind: 'youtube', title: 'Kotlin coroutines course', topicId: kotlin.id, sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
      const unfiled = await createStudyResource({ kind: 'external', title: 'Unfiled article', sourceUrl: 'https://example.com/article' });
      await createStudyResource({ kind: 'external', title: 'Reading list', sourceUrl: 'https://example.com/reading' });
      await db.update(studyUnits).set({ blocks: [newTextBlock('First'), newTextBlock('Second'), newTextBlock('Third')] }).where(eq(studyUnits.id, topic.unitId));
      await db.update(studyUnits).set({ blocks: [newTextBlock('Delivery notes')], updatedAt: new Date(Date.now() - 86400000) }).where(eq(studyUnits.id, design.unitId));
      await db.update(studyResources).set({ lastUnitId: video.unitId }).where(eq(studyResources.id, video.id));
      await db.update(studyResources).set({ lastUnitId: pdf.unitId, pageCount: 246 }).where(eq(studyResources.id, pdf.id));
      await db.update(studyUnits).set({ lastSeconds: 454, completed: true, updatedAt: new Date() }).where(eq(studyUnits.id, video.unitId));
      await db.update(studyUnits).set({ lastPage: 27, updatedAt: new Date(Date.now() - 3600000) }).where(eq(studyUnits.id, pdf.unitId));
      await db.insert(recallCards).values(Array.from({ length: 3 }, () => ({ id: crypto.randomUUID(), question: 'Explain replication', answer: 'Replicate state across nodes.', sourceTitle: 'Distributed Systems', studyUnitId: topic.unitId, schedule: newRecallSchedule(new Date('2020-01-01')), dueAt: new Date('2020-01-01') })));
      const fixture = { topic: topic.id, video: video.id, destination: kotlin.id };
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'study-home', LEETANKI_STUDY_HOME_FIXTURE: JSON.stringify(fixture) }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { output += value; });
        const timer = setTimeout(() => child.kill('SIGTERM'), 70000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
      });
      expect(output).toContain('DESKTOP_STUDY_HOME_SMOKE_OK');
      expect((await db.select().from(studyResources).where(eq(studyResources.id, unfiled.id)))[0].topicId).toBe(kotlin.id);
    } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 90000);
});

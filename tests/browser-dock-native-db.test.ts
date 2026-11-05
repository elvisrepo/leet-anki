import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_BROWSER_DOCK_NATIVE)('moves the native browser in Study, Practice and Notes without reloading websites', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems, attempts, progress, studyUnits } = await import('../lib/db/schema');
  const { createStudyResource } = await import('../lib/study-queries');
  const profile = await mkdtemp('/tmp/leetanki-browser-dock-');
  try {
    const topic = await createStudyResource({ kind: 'topic', title: 'Browser docking' });
    const { eq } = await import('drizzle-orm');
    await db.update(studyUnits).set({ blocks: [{ id: 'tutor-code', type: 'code', language: 'python', code: 'def fib(n):\n    if n < 2:\n        return n\n    return fib(n-1) + fib(n-2)\n\nprint(fib(5))' }, { id: 'zoom-text', type: 'text', text: '## Readable text\n\nKeep zoom separate from saved content.' }, { id: 'zoom-board', type: 'board', scene: { elements: [], files: {} } }] }).where(eq(studyUnits.id, topic.unitId));
    const source = await createStudyResource({ kind: 'external', title: 'Browser docking source', topicId: topic.id, sourceUrl: 'https://example.com/' });
    const google: { id: string; url: string }[] = [];
    for (const kind of ['google_docs', 'google_sheets'] as const) {
      const product = kind === 'google_docs' ? 'document' : 'spreadsheets';
      const url = `https://docs.google.com/${product}/d/editor-fixture/edit${kind === 'google_sheets' ? '#gid=123' : ''}`;
      const material = await createStudyResource({ kind, title: `Editing ${kind}`, topicId: topic.id, sourceUrl: url, previewUrl: `https://docs.google.com/${product}/d/e/published-fixture/${kind === 'google_docs' ? 'pub' : 'pubhtml'}` });
      google.push({ id: material.id, url });
    }
    const [practiceTopic] = await db.insert(topics).values({ slug: 'browser-dock', name: 'Browser docking', sortOrder: 999 }).returning();
    const [problem] = await db.insert(problems).values({ slug: 'browser-dock-problem', title: 'Browser docking problem', difficulty: 'easy', topicId: practiceTopic.id, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
    await db.insert(progress).values({ problemId: problem.id });
    const [attempt] = await db.insert(attempts).values({ problemId: problem.id, studyDate: '2026-11-04', outcome: 'hints', durationSeconds: 1091 }).returning();
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3351', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'browser-dock', LEETANKI_BROWSER_DOCK_FIXTURE: JSON.stringify({ source: source.id, slug: problem.slug, attemptId: attempt.id, google }) }, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', data => { output += data; process.stdout.write(data); }); child.stderr.on('data', data => { output += data; process.stderr.write(data); });
      const timer = setTimeout(() => child.kill('SIGTERM'), 150000);
      child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
    });
    expect(output).toContain('DESKTOP_BROWSER_DOCK_SMOKE_OK');
    expect((await db.select().from(studyUnits).where(eq(studyUnits.id, topic.unitId)))[0].blocks.map(block => block.id)).toEqual(['tutor-code', 'zoom-text', 'zoom-board']);
  } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
}, 170000);

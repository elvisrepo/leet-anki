import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_DESIGN_RUNBOOK_NATIVE)('Runbook in the desktop workspace', () => {
  it('preserves the drawing and runbook while moving, closing and restoring panes', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { topics, problems, designBoards } = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-runbook-'));
    let topicId: number | undefined;
    try {
      const [topic] = await db.insert(topics).values({ slug: 'runbook-smoke', name: 'Runbook fixture', sortOrder: 999 }).returning(); topicId = topic.id;
      const [problem] = await db.insert(problems).values({ slug: 'runbook-smoke', title: 'Design a URL shortener', track: 'design', difficulty: 'medium', topicId, orderInTopic: 1, leetcodeUrl: 'https://example.com', description: 'Design a URL shortener with reliable redirects.' }).returning();
      const scene = { type: 'excalidraw', version: 2, elements: [{ id: 'design-fixture', type: 'rectangle', x: 20, y: 20, width: 120, height: 80, angle: 0, strokeColor: '#ffffff', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false }], files: {} };
      await db.insert(designBoards).values({ problemId: problem.id, scene });
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'design-runbook' }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = ''; child.stdout.on('data', value => { output += value; if(process.env.LEETANKI_NATIVE_VERBOSE) process.stdout.write(value); }); child.stderr.on('data', value => { output += value; if(process.env.LEETANKI_NATIVE_VERBOSE) process.stderr.write(value); });
        const timer = setTimeout(() => child.kill('SIGTERM'), 70000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
      });
      expect(output).toContain('DESKTOP_DESIGN_RUNBOOK_SMOKE_OK');
      expect(output).toContain('movablePanes');
      expect((await db.select().from(designBoards).where(eq(designBoards.problemId, problem.id)))[0].scene).toEqual(scene);
    } finally { if (topicId) await db.delete(topics).where(eq(topics.id, topicId)); await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 90000);
});

import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_DESIGN_RUNBOOK_NATIVE)('Runbook in the desktop workspace', () => {
  it('keeps checklist state, runs the timer and opens references and scale estimates', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { topics, problems } = await import('../lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-runbook-'));
    let topicId: number | undefined;
    try {
      const [topic] = await db.insert(topics).values({ slug: 'runbook-smoke', name: 'Runbook fixture', sortOrder: 999 }).returning(); topicId = topic.id;
      await db.insert(problems).values({ slug: 'runbook-smoke', title: 'Design a URL shortener', track: 'design', difficulty: 'medium', topicId, orderInTopic: 1, leetcodeUrl: 'https://example.com', description: 'Design a URL shortener with reliable redirects.' });
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'design-runbook' }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = ''; child.stdout.on('data', value => { output += value; }); child.stderr.on('data', value => { output += value; });
        const timer = setTimeout(() => child.kill('SIGTERM'), 70000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
      });
      expect(output).toContain('DESKTOP_DESIGN_RUNBOOK_SMOKE_OK');
    } finally { if (topicId) await db.delete(topics).where(eq(topics.id, topicId)); await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 90000);
});

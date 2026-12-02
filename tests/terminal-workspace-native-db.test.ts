import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_TERMINAL_NATIVE)('runs terminals and persistent Herdr clients inside movable desktop panes', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems } = await import('../lib/db/schema');
  const { createStudyResource } = await import('../lib/study-queries');
  const profile = await mkdtemp('/tmp/leetanki-terminal-ui-');
  try {
    const topic = await createStudyResource({ kind: 'topic', title: 'Terminal fixture' });
    const emptyTopic = await createStudyResource({ kind: 'topic', title: 'Notebook, terminal and browser' });
    const source = await createStudyResource({ kind: 'external', title: 'Terminal material', topicId: topic.id, sourceUrl: 'https://example.com/' });
    const [practiceTopic] = await db.insert(topics).values({ slug: 'terminal-ui', name: 'Terminal UI', sortOrder: 999 }).returning();
    const [problem] = await db.insert(problems).values({ slug: 'terminal-ui-problem', title: 'Terminal UI problem', difficulty: 'easy', topicId: practiceTopic.id, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, SHELL: '/bin/bash', XDG_CONFIG_HOME: `${profile}/config`, XDG_DATA_HOME: `${profile}/data`, XDG_STATE_HOME: `${profile}/state`, HERDR_CONFIG_PATH: `${profile}/config/herdr/config.toml`, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3352', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'terminal-workspace', LEETANKI_TERMINAL_FIXTURE: JSON.stringify({ source: source.id, emptyTopic: emptyTopic.id, slug: problem.slug, cwd: profile, herdrSession: `leetanki-test-${randomUUID().slice(0, 8)}` }) }, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', data => { output += data; process.stdout.write(data); }); child.stderr.on('data', data => { output += data; process.stderr.write(data); });
      const timer = setTimeout(() => child.kill('SIGTERM'), 150000);
      child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
    });
    expect(output).toContain('DESKTOP_TERMINAL_WORKSPACE_SMOKE_OK');
  } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
}, 170000);

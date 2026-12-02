import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { projectFiles } from '../desktop/project-files.mjs';
import { companionPdf } from './fixtures/companion-pdf';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_TERMINAL_NATIVE)('runs terminals and persistent Herdr clients inside movable desktop panes', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems } = await import('../lib/db/schema');
  const { createStudyResource } = await import('../lib/study-queries');
  const profile = await mkdtemp('/tmp/leetanki-terminal-ui-');
  try {
    const topic = await createStudyResource({ kind: 'topic', title: 'Terminal fixture' });
    const emptyTopic = await createStudyResource({ kind: 'topic', title: 'Notebook, terminal and browser' });
    const project = `${profile}/project`;
    await mkdir(`${project}/src`, { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-C', project, ...args], { stdio: 'pipe' });
    git('init', '-q', '-b', 'main');
    const record = (...args: string[]) => git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgSign=false', '-c', 'core.hooksPath=' + profile, ...args);
    await writeFile(`${project}/PROJECT-STATUS.md`, '# Project status\n\nOld project text.\n');
    git('add', 'PROJECT-STATUS.md');
    record('commit', '-qm', 'Initial status');
    git('switch', '-q', '-c', 'review-notes');
    await writeFile(`${project}/REVIEW.md`, '# Review notes\n');
    git('add', 'REVIEW.md');
    record('commit', '-qm', 'Add review notes');
    git('switch', '-q', 'main');
    record('merge', '--no-ff', '-qm', 'Merge review notes', 'review-notes');
    await writeFile(`${project}/PROJECT-STATUS.md`, '# Project status\n\nRead **local files** while studying.\n');
    await writeFile(`${project}/src/main.ts`, 'const ready: boolean = true;\n');
    await projectFiles(`${profile}/project-folders.json`).select(emptyTopic.id, project);
    const source = await createStudyResource({ kind: 'external', title: 'Terminal material', topicId: topic.id, sourceUrl: 'https://example.com/' });
    const [practiceTopic] = await db.insert(topics).values({ slug: 'terminal-ui', name: 'Terminal UI', sortOrder: 999 }).returning();
    const [problem] = await db.insert(problems).values({ slug: 'terminal-ui-problem', title: 'Terminal UI problem', difficulty: 'easy', topicId: practiceTopic.id, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, SHELL: '/bin/bash', XDG_CONFIG_HOME: `${profile}/config`, XDG_DATA_HOME: `${profile}/data`, XDG_STATE_HOME: `${profile}/state`, HERDR_CONFIG_PATH: `${profile}/config/herdr/config.toml`, STUDY_PDF_DIR: `${profile}/study-pdfs`, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3352', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'terminal-workspace', LEETANKI_TERMINAL_FIXTURE: JSON.stringify({ source: source.id, emptyTopic: emptyTopic.id, slug: problem.slug, cwd: profile, pdf: companionPdf().toString('base64'), herdrSession: `leetanki-test-${randomUUID().slice(0, 8)}` }) }, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', data => { output += data; process.stdout.write(data); }); child.stderr.on('data', data => { output += data; process.stderr.write(data); });
      const timer = setTimeout(() => child.kill('SIGTERM'), 150000);
      child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
    });
    expect(output).toContain('DESKTOP_TERMINAL_WORKSPACE_SMOKE_OK');
  } finally { await closeDb(); await rm(profile, { recursive: true, force: true }); }
}, 170000);

import { expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_NOTES_DOCK_NATIVE)('keeps one live note, graph and problem-note form through pane layouts and navigation', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { knowledgeNotes, topics, problems, progress } = await import('../lib/db/schema');
  const { eq } = await import('drizzle-orm');
  const main = randomUUID(), target = randomUUID();
  try {
    await db.insert(knowledgeNotes).values([
      { id: main, title: 'Notes docking fixture', tags: ['hash-map'], blocks: [{ id: 'note-text', type: 'text', text: `# Fixture heading\n\nOriginal note text. [Linked note target](/notes/${target})` }] },
      { id: target, title: 'Linked note target', tags: ['hash-map'], blocks: [{ id: 'target-text', type: 'text', text: 'Target note content' }] },
    ]);
    const [topic] = await db.insert(topics).values({ slug: 'notes-dock-fixture', name: 'Notes docking fixture', sortOrder: 99 }).returning();
    const [problem] = await db.insert(problems).values({ slug: 'notes-dock-fixture', title: 'Notes problem fixture', difficulty: 'easy', topicId: topic.id, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
    await db.insert(progress).values({ problemId: problem.id, keyInsight: 'Original problem insight', commonMistake: 'Original mistake', notes: 'Original problem notes' });
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/check-notes-dock.mjs'], { env: { ...process.env, DOCK_FIXTURE_NOTE: main, DOCK_FIXTURE_TARGET: target, DOCK_FIXTURE_PROBLEM: String(problem.id) }, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', chunk => { output += chunk; process.stdout.write(chunk); }); child.stderr.on('data', chunk => { output += chunk; process.stderr.write(chunk); }); child.once('error', reject); child.once('exit', code => code === 0 ? resolve(output) : reject(new Error(output)));
    });
    expect(output).toContain('Notes docking browser check passed');
    const [note] = await db.select().from(knowledgeNotes).where(eq(knowledgeNotes.id, main));
    expect(note.title).toBe('Renamed docking fixture');
    expect(note.blocks).toHaveLength(1);
    expect(note.blocks[0]).toMatchObject({ id: 'note-text', text: expect.stringContaining('Docked note survives') });
    expect(await db.select().from(knowledgeNotes)).toHaveLength(2);
    expect((await db.select().from(progress).where(eq(progress.problemId, problem.id)))[0]).toMatchObject({ keyInsight: 'Docked problem insight', commonMistake: 'Original mistake', notes: 'Original problem notes' });
  } finally { await closeDb(); }
}, 180000);

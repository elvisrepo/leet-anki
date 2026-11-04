import { expect, it } from 'vitest';
import { spawn } from 'node:child_process';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_PRACTICE_DOCK_NATIVE)('retains code, drawings, solution and notes through pane movement and restoration', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { topics, problems, progress, problemCode, problemDescriptions, problemSolutionNotes, designBoards } = await import('../lib/db/schema');
  const { eq } = await import('drizzle-orm');
  try {
    const [topic] = await db.insert(topics).values({ slug: 'practice-dock-fixture', name: 'Arrays & Hashing', sortOrder: 99 }).returning();
    const [problem] = await db.insert(problems).values({ slug: 'practice-dock-fixture', title: 'Practice docking fixture', track: 'dsa', difficulty: 'easy', topicId: topic.id, orderInTopic: 1, leetcodeUrl: 'https://leetcode.com/problems/two-sum/' }).returning();
    await db.insert(problemDescriptions).values({ problemId: problem.id, html: '<p>Fixture description. Keep your work while arranging panes.</p>', python3: 'print("starter")' });
    await db.insert(problemCode).values({ problemId: problem.id, code: 'print("original")' });
    await db.insert(progress).values({ problemId: problem.id, keyInsight: 'Original insight', commonMistake: 'Original mistake', notes: 'Original notes' });
    await db.insert(problemSolutionNotes).values({ problemId: problem.id, blocks: [{ id: 'solution-text', type: 'text', text: 'Original solution' }] });
    const scene = { type: 'excalidraw', version: 2, elements: [{ id: 'rectangle', type: 'rectangle', x: 0, y: 0, width: 120, height: 80, angle: 0, strokeColor: '#ffffff', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false }], files: {} };
    await db.insert(designBoards).values({ problemId: problem.id, scene });
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/check-practice-dock.mjs'], { env: { ...process.env, DOCK_FIXTURE_PROBLEM: String(problem.id) }, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', chunk => { output += chunk; process.stdout.write(chunk); }); child.stderr.on('data', chunk => { output += chunk; process.stderr.write(chunk); });
      child.once('error', reject); child.once('exit', code => code === 0 ? resolve(output) : reject(new Error(output)));
    });
    expect(output).toContain('Practice docking browser check passed');
    expect((await db.select().from(problemCode).where(eq(problemCode.problemId, problem.id)))[0].code).toContain('# Docked code survives');
    expect((await db.select().from(progress).where(eq(progress.problemId, problem.id)))[0]).toMatchObject({ keyInsight: 'Updated docking insight', commonMistake: 'Original mistake', notes: 'Original notes' });
    expect(JSON.stringify((await db.select().from(problemSolutionNotes).where(eq(problemSolutionNotes.problemId, problem.id)))[0].blocks)).toContain('Docked solution survives');
    expect((await db.select().from(designBoards).where(eq(designBoards.problemId, problem.id)))[0].scene).toMatchObject({ elements: [expect.objectContaining({ id: 'rectangle', isDeleted: false })] });
  } finally { await closeDb(); }
}, 180000);

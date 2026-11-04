import { expect, it } from 'vitest';
import { spawn } from 'node:child_process';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_STUDY_DOCK_NATIVE)('keeps one editable notebook while docking, closing and restoring panes', async () => {
  const { db, closeDb } = await import('../lib/db/client');
  const { studyUnits } = await import('../lib/db/schema');
  const { createStudyResource, saveStudyBlocks, getStudyUnit } = await import('../lib/study-queries');
  try {
    const topic = await createStudyResource({ kind: 'topic', title: 'Docking fixture' });
    const source = await createStudyResource({ kind: 'external', title: 'Fixture source', topicId: topic.id, sourceUrl: 'https://example.com/source' });
    const other = await createStudyResource({ kind: 'external', title: 'Second material', topicId: topic.id, sourceUrl: 'https://example.com/second' });
    const image = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="blue"/></svg>').toString('base64')}`;
    await saveStudyBlocks(topic.unitId, { tags: [], blocks: [
      { id: 'fixture-text', type: 'text', title: 'Dock text', text: 'Original notebook text' },
      { id: 'fixture-drawing', type: 'board', title: 'Dock drawing', scene: { type: 'excalidraw', version: 2, source: 'leetanki', elements: [{ id: 'picture', type: 'image', x: 0, y: 0, width: 100, height: 100, angle: 0, strokeColor: 'transparent', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, status: 'saved', fileId: 'pixel', scale: [1, 1], crop: null }], files: { pixel: { id: 'pixel', mimeType: 'image/svg+xml', dataURL: image, created: 1 } } } },
    ] });
    const result = await new Promise<{ code: number | null; output: string }>((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/check-study-dock.mjs'], { env: { ...process.env, DOCK_FIXTURE_SOURCE: source.id, DOCK_FIXTURE_UNIT: source.unitId, DOCK_FIXTURE_OTHER: other.id, DOCK_FIXTURE_NOTE: topic.unitId }, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; child.stdout.on('data', chunk => { output += chunk; process.stdout.write(chunk); }); child.stderr.on('data', chunk => { output += chunk; process.stderr.write(chunk); }); child.once('error', reject); child.once('exit', code => resolve({ code, output }));
    });
    expect(result.output).toContain('Study docking browser check passed'); expect(result.code).toBe(0);
    const note = await getStudyUnit(topic.unitId, topic.id);
    expect(note?.blocks.filter(block => block.id === 'fixture-text')).toHaveLength(1);
    expect(note?.blocks.find(block => block.type === 'text' && block.id === 'fixture-text')).toMatchObject({ text: expect.stringContaining('Docked edit survives') });
    const board = note?.blocks.find(block => block.type === 'board');
    const { readDrawingScene } = await import('../lib/excalidraw-scene');
    const scene = readDrawingScene(board?.type === 'board' ? board.scene : null);
    expect(scene.elements[0]).toMatchObject({ type: 'image', fileId: 'pixel', isDeleted: false, width: 100, height: 100 });
    expect(scene.files.pixel.mimeType).toBe('image/svg+xml');
    expect(Buffer.from(scene.files.pixel.dataURL.split(',')[1], 'base64').toString()).toContain('fill="blue"');
    expect((await db.select().from(studyUnits)).filter(unit => unit.resourceId === topic.id)).toHaveLength(1);
  } finally { await closeDb(); }
}, 180000);

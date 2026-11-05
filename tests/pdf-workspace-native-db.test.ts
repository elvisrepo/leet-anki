import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';
function demoPdf() {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let page = 1; page <= 2; page++) {
    const text = `BT /F1 22 Tf 50 740 Td (Distributed systems study guide) Tj 0 -50 Td /F1 14 Tf (Chapter ${page}: Replication and failure recovery) Tj 0 -35 Td (Replicas keep copies of data on multiple machines.) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + (page - 1) * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const start = Buffer.byteLength(pdf); pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf);
}
describe.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_PDF_WORKSPACE_NATIVE)('PDF workspace native UI', () => {
  it('restores PDF and drawing views, saves shared notes and advances chapters', async () => {
    const { db, closeDb } = await import('../lib/db/client');
    const { studyUnits } = await import('../lib/db/schema');
    const { createStudyResource, initializeStudyPdf, listStudyUnits, getStudyUnit } = await import('../lib/study-queries');
    const { saveStudyPdf, deleteStudyFile } = await import('../lib/study-storage');
    const { newTextBlock, newBoardBlock } = await import('../lib/journal');
    const { eq } = await import('drizzle-orm');
    const profile = await mkdtemp(path.join(os.tmpdir(), 'leet-pdf-workspace-')); let fileName: string | null = null;
    try {
      const topic = await createStudyResource({ kind: 'topic', title: 'Distributed Systems' });
      const stored = await saveStudyPdf(new ReadableStream({ start(controller) { controller.enqueue(demoPdf()); controller.close(); } })); fileName = stored.fileName;
      const pdf = await createStudyResource({ kind: 'pdf', title: 'Distributed systems study guide', topicId: topic.id, ...stored });
      await initializeStudyPdf(pdf.id, 2, [{ title: 'Replication', page: 1, parent: null }, { title: 'Failure recovery', page: 2, parent: null }]);
      const chapters = (await listStudyUnits(pdf.id)).filter(unit => unit.pageStart);
      const drawing = newBoardBlock();
      await db.update(studyUnits).set({ blocks: [newTextBlock(`What happens when a replica fails?\n\n[Study guide](/study/${pdf.id}?unit=${chapters[0].id}&page=1)`), { id: crypto.randomUUID(), type: 'code', language: 'python', code: 'replicas = 3' }, drawing] }).where(eq(studyUnits.id, topic.unitId));
      const fixture = { pdf: pdf.id, chapter: chapters[0].id, next: chapters[1].id, drawing: drawing.id, drawingOnly: process.env.LEETANKI_DRAWING_ONLY_NATIVE === '1' };
      const output = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['scripts/run-desktop.mjs', '--production', '--smoke-test'], { env: { ...process.env, APP_PASSCODE: '', LEETANKI_DESKTOP_URL: 'http://localhost:3221', LEETANKI_DESKTOP_PROFILE: profile, LEETANKI_DESKTOP_SMOKE_ONLY: 'pdf-workspace', LEETANKI_PDF_WORKSPACE_FIXTURE: JSON.stringify(fixture) }, stdio: ['ignore', 'pipe', 'pipe'] });
        let output = ''; child.stdout.on('data', value => { output += value; if (process.env.LEETANKI_NATIVE_VERBOSE) process.stdout.write(value); }); child.stderr.on('data', value => { output += value; if (process.env.LEETANKI_NATIVE_VERBOSE) process.stderr.write(value); });
        const timer = setTimeout(() => child.kill('SIGTERM'), 100000);
        child.once('error', reject); child.once('exit', code => { clearTimeout(timer); if (code === 0) resolve(output); else reject(new Error(output)); });
      });
      expect(output).toContain('DESKTOP_PDF_WORKSPACE_SMOKE_OK');
      expect(output).toContain('STUDY_VIEW_RESUME_OK');
      const notebook = (await getStudyUnit(topic.unitId))!;
      expect(notebook.blocks).toHaveLength(4);
      expect(notebook.blocks[2]).toMatchObject({ type: 'board', scene: { elements: expect.arrayContaining([expect.objectContaining({ type: 'rectangle' }), expect.objectContaining({ type: 'image' })]) } });
      const scene = (notebook.blocks[2] as { scene: { files: Record<string, unknown> } }).scene;
      expect(Object.keys(scene.files)).toHaveLength(1);
      expect(notebook.blocks.filter(block => block.type === 'image')).toHaveLength(0);
      expect(notebook.blocks[3]).toMatchObject({ type: 'text', text: expect.stringContaining(`page=1`) });
      if (!fixture.drawingOnly) expect((await getStudyUnit(chapters[0].id))!.completed).toBe(true);
      expect((await getStudyUnit(chapters[0].id))!.blocks).toEqual([]);
    } finally { if (fileName) await deleteStudyFile(fileName); await closeDb(); await rm(profile, { recursive: true, force: true }); }
  }, 120000);
});

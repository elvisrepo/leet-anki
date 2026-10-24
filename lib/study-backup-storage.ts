import { db } from './db/client';
import { studyResources, studyUnits, studyAnnotations } from './db/schema';
import { studyPdfBase64, saveStudyPdf, deleteStudyFile } from './study-storage';
import type { StudyBackup } from './study';
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function exportStudy(): Promise<StudyBackup> {
  const [resources, units, annotations] = await Promise.all([db.select().from(studyResources), db.select().from(studyUnits), db.select().from(studyAnnotations)]);
  const pdfs: Record<string, string> = {};
  for (const resource of resources) if (resource.kind === 'pdf') { if (!resource.fileName) throw new Error(`Missing PDF for ${resource.title}`); pdfs[resource.id] = await studyPdfBase64(resource.fileName); }
  return { resources: resources.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), units: units.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() })), annotations: annotations.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), pdfs };
}
export async function prepareStudyRestore(input: StudyBackup) {
  const files: string[] = [];
  try {
    const resources = [];
    for (const resource of input.resources) {
      if (resource.kind !== 'pdf') { resources.push({ ...resource, fileName: null }); continue; }
      const bytes = Buffer.from(input.pdfs[resource.id], 'base64');
      const stored = await saveStudyPdf(new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } })); files.push(stored.fileName); resources.push({ ...resource, ...stored });
    }
    return { ...input, resources, stagedFiles: files };
  } catch (error) { await Promise.all(files.map((file) => deleteStudyFile(file))); throw error; }
}
export async function restoreStudy(tx: Transaction, input: Awaited<ReturnType<typeof prepareStudyRestore>>, assets: Map<number, number>) {
  const previous = await tx.select({ name: studyResources.fileName }).from(studyResources);
  await tx.delete(studyResources);
  for (const resource of input.resources) await tx.insert(studyResources).values({ ...resource, createdAt: new Date(resource.createdAt) });
  for (const unit of input.units) await tx.insert(studyUnits).values({ ...unit, blocks: unit.blocks.map((block) => block.type === 'image' ? { ...block, assetId: assets.get(block.assetId) ?? block.assetId } : block), updatedAt: new Date(unit.updatedAt) });
  for (const annotation of input.annotations) await tx.insert(studyAnnotations).values({ ...annotation, createdAt: new Date(annotation.createdAt) });
  return previous.flatMap((row) => row.name ?? []);
}

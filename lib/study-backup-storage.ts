import { db } from './db/client';
import { studyResources, studyUnits, studyAnnotations } from './db/schema';
import { studyPdfBase64, saveStudyPdf, deleteStudyFile } from './study-storage';
import type { StudyBackup } from './study';
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function exportStudy(includePdfs = true): Promise<StudyBackup> {
  const [resources, units, annotations] = await Promise.all([db.select().from(studyResources), db.select().from(studyUnits), db.select().from(studyAnnotations)]);
  const pdfs: Record<string, string> = {};
  if (includePdfs) for (const resource of resources) if (resource.kind === 'pdf') { if (!resource.fileName) throw new Error(`Missing PDF for ${resource.title}`); pdfs[resource.id] = await studyPdfBase64(resource.fileName); }
  return { resources: resources.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt?.toISOString() ?? null })), units: units.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString(), deletedAt: row.deletedAt?.toISOString() ?? null })), annotations: annotations.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), pdfs };
}
export interface StudyPdfStream { stream: ReadableStream<Uint8Array>; done: Promise<void> }
export type StudyPdfSources = Map<string, () => StudyPdfStream>;
export async function prepareStudyRestore(input: StudyBackup, sources?: StudyPdfSources) {
  const files: string[] = [];
  try {
    const resources = [];
    for (const resource of input.resources) {
      if (resource.kind !== 'pdf') { resources.push({ ...resource, fileName: null }); continue; }
      const source = sources?.get(resource.id)?.();
      if (sources && !source) throw new Error('Missing PDF in backup');
      const stream = source?.stream ?? new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(Buffer.from(input.pdfs[resource.id], 'base64')); controller.close(); } });
      const stored = await saveStudyPdf(stream);
      files.push(stored.fileName);
      if (source) await source.done;
      if (stored.byteSize !== resource.byteSize) throw new Error('PDF size does not match its metadata');
      resources.push({ ...resource, ...stored });
    }
    return { ...input, resources, stagedFiles: files };
  } catch (error) { await Promise.all(files.map((file) => deleteStudyFile(file))); throw error; }
}
export async function restoreStudy(tx: Transaction, input: Awaited<ReturnType<typeof prepareStudyRestore>>, assets: Map<number, number>) {
  const previous = await tx.select({ name: studyResources.fileName }).from(studyResources);
  await tx.delete(studyResources);
  for (const resource of [...input.resources].sort((a, b) => Number(b.kind === 'topic') - Number(a.kind === 'topic'))) await tx.insert(studyResources).values({ ...resource, deletedAt: resource.deletedAt ? new Date(resource.deletedAt) : null, createdAt: new Date(resource.createdAt) });
  for (const unit of input.units) await tx.insert(studyUnits).values({ ...unit, deletedAt: unit.deletedAt ? new Date(unit.deletedAt) : null, noteRevision: unit.noteRevision ?? 0, blocks: unit.blocks.map((block) => block.type === 'image' ? { ...block, assetId: assets.get(block.assetId) ?? block.assetId } : block), updatedAt: new Date(unit.updatedAt) });
  for (const annotation of input.annotations) await tx.insert(studyAnnotations).values({ ...annotation, createdAt: new Date(annotation.createdAt) });
  return previous.flatMap((row) => row.name ?? []);
}

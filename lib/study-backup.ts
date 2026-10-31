import { notebookAssetIds } from './notebook-assets';
import { googleStudySource, isGoogleStudyKind } from './google-study';
import { MAX_PDF_BYTES, orderedStudyUnits, safeSourceUrl, validStudyAnnotationData, type StudyBackup } from './study';
import { validateBlocks } from './journal';
const record = (input: unknown): input is Record<string, unknown> => typeof input === 'object' && input !== null && !Array.isArray(input);
const id = (input: unknown): input is string => typeof input === 'string' && /^[a-f0-9-]{36}$/i.test(input);
const positive = (input: unknown) => Number.isSafeInteger(input) && Number(input) > 0;
const timestamp = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
export function validateStudyBackup(input: unknown, imageAssets: unknown, pdfSizes?: Record<string, number>): string[] {
  const errors: string[] = [], fail = (message: string) => { if (errors.length < 20) errors.push(`study: ${message}`); };
  if (!record(input) || !Array.isArray(input.resources) || !Array.isArray(input.units) || !Array.isArray(input.annotations) || !record(input.pdfs)) return ['study must contain resources, units, annotations and PDF files'];
  if (input.resources.length > 10000 || input.units.length > 100000 || input.annotations.length > 200000) return ['Study backup exceeds the supported collection size'];
  const resources = new Map<string, Record<string, unknown>>(), units = new Map<string, Record<string, unknown>>(), annotations = new Set<string>();
  for (const row of input.resources) {
    if (!record(row) || !id(row.id) || resources.has(row.id)) { fail('invalid or duplicate material id'); continue; }
    resources.set(row.id, row);
    if (row.deletedAt !== undefined && row.deletedAt !== null && !timestamp(row.deletedAt)) fail('invalid material Trash timestamp');
    if (typeof row.title !== 'string' || !row.title.trim() || row.title.length > 200 || typeof row.topic !== 'string' || row.topic.length > 100 || !['topic', 'pdf', 'youtube', 'external', 'google_docs', 'google_sheets'].includes(String(row.kind)) || !timestamp(row.createdAt) || typeof row.outlineImported !== 'boolean' || (row.pageCount !== null && !positive(row.pageCount))) fail('invalid material metadata');
    if (row.description !== undefined && (typeof row.description !== 'string' || row.description.length > 4000)) fail('invalid topic description');
    if (row.sortOrder !== undefined && (!Number.isSafeInteger(row.sortOrder) || Number(row.sortOrder) < -2147483648 || Number(row.sortOrder) > 2147483647)) fail('invalid material order');
    if (row.completed !== undefined && typeof row.completed !== 'boolean') fail('invalid material completion');
    if (isGoogleStudyKind(String(row.kind)) && (typeof row.sourceUrl !== 'string' || googleStudySource(row.sourceUrl)?.kind !== row.kind)) fail('invalid Google document URL');
    if (row.kind === 'pdf') {
      if (pdfSizes !== undefined) {
        const size = pdfSizes[row.id];
        if (!positive(size) || size > MAX_PDF_BYTES || row.byteSize !== size) fail('missing PDF or size does not match its metadata');
        continue;
      }
      const bytes = input.pdfs[row.id];
      if (typeof bytes !== 'string' || bytes.length > Math.ceil(MAX_PDF_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(bytes) || bytes.length % 4 !== 0) { fail('missing or invalid PDF bytes'); continue; }
      try { if (!atob(bytes.slice(0, Math.min(bytes.length, 1368))).includes('%PDF-')) fail('invalid PDF signature'); } catch { fail('invalid PDF encoding'); }
      const size = bytes.length / 4 * 3 - (bytes.endsWith('==') ? 2 : bytes.endsWith('=') ? 1 : 0);
      if (row.byteSize !== size || size > MAX_PDF_BYTES || size === 0) fail('PDF size does not match its metadata');
    } else if (row.kind === 'topic') {
      if (row.sourceUrl !== null || row.fileName !== null || row.byteSize !== 0 || row.topicId != null) fail('invalid study topic');
    } else if (typeof row.sourceUrl !== 'string' || !safeSourceUrl(row.sourceUrl) || row.fileName !== null || row.byteSize !== 0) fail('invalid course URL or file metadata');
  }
  for (const row of resources.values()) if (row.topicId != null && (typeof row.topicId !== 'string' || resources.get(row.topicId)?.kind !== 'topic')) fail('invalid material topic');
  for (const key of Object.keys(input.pdfs)) if (resources.get(key)?.kind !== 'pdf') fail('PDF file has no matching material');
  if (pdfSizes !== undefined) {
    if (Object.keys(input.pdfs).length) fail('archive metadata must not contain inline PDFs');
    for (const key of Object.keys(pdfSizes)) if (resources.get(key)?.kind !== 'pdf') fail('PDF file has no matching material');
  }
  for (const row of input.units) {
    if (!record(row) || !id(row.id) || units.has(row.id)) { fail('invalid or duplicate chapter id'); continue; }
    units.set(row.id, row);
    if (row.deletedAt !== undefined && row.deletedAt !== null && !timestamp(row.deletedAt)) fail('invalid chapter Trash timestamp');
    if (row.noteRevision !== undefined && (!Number.isSafeInteger(row.noteRevision) || Number(row.noteRevision) < 0 || Number(row.noteRevision) > 2147483647)) fail('invalid chapter note revision');
    const resource = resources.get(String(row.resourceId));
    if (row.lastVideoId !== undefined && row.lastVideoId !== null && (typeof row.lastVideoId !== 'string' || !/^[\w-]{11}$/.test(row.lastVideoId))) fail('invalid saved video id');
    if (!resource || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 200 || !Number.isSafeInteger(row.sortOrder) || typeof row.completed !== 'boolean' || !positive(row.lastPage) || !Number.isSafeInteger(row.lastSeconds) || Number(row.lastSeconds) < 0 || !timestamp(row.updatedAt)) fail('invalid chapter metadata');
    if ((row.pageStart !== null && !positive(row.pageStart)) || (row.pageEnd !== null && !positive(row.pageEnd)) || (row.pageStart && row.pageEnd && Number(row.pageEnd) < Number(row.pageStart)) || (resource?.pageCount && [row.lastPage, row.pageStart, row.pageEnd].some((page) => page !== null && Number(page) > Number(resource.pageCount)))) fail('invalid chapter page range');
    if (row.sourceUrl !== null && (typeof row.sourceUrl !== 'string' || !safeSourceUrl(row.sourceUrl))) fail('invalid lesson URL');
    if (!Array.isArray(row.tags) || row.tags.length > 30 || row.tags.some((tag) => typeof tag !== 'string' || tag.length > 50)) fail('invalid note tags');
    if (resource && isGoogleStudyKind(String(resource.kind)) && row.sourceUrl !== null && (typeof row.sourceUrl !== 'string' || googleStudySource(row.sourceUrl)?.kind !== resource.kind)) fail('invalid Google section URL');
    const valid = validateBlocks(row.blocks); if (!valid.ok) fail(valid.error); else for (const id of notebookAssetIds(valid.blocks)) if (!record(imageAssets) || !record(imageAssets[String(id)])) fail('notes reference a missing image asset');
  }
  for (const row of units.values()) if (row.parentId !== null && (!units.has(String(row.parentId)) || units.get(String(row.parentId))?.resourceId !== row.resourceId)) fail('invalid chapter parent');
  for (const row of units.values()) if (!row.deletedAt && row.parentId !== null && units.get(String(row.parentId))?.deletedAt) fail('active chapter has a trashed parent');
  const typed = [...units.values()] as unknown as StudyBackup['units'];
  if (orderedStudyUnits(typed).length !== typed.length) fail('chapter hierarchy contains a cycle');
  for (const [resourceId, resource] of resources) { if (!typed.some((unit) => unit.resourceId === resourceId && !unit.deletedAt)) fail('each material needs at least one notes document'); if (resource.lastUnitId != null && units.get(String(resource.lastUnitId))?.resourceId !== resourceId) fail('invalid last chapter reference'); }
  for (const row of input.annotations) {
    if (!record(row) || typeof row.id !== 'string' || !/^[\w-]{1,100}$/.test(row.id) || annotations.has(row.id)) { fail('invalid or duplicate annotation id'); continue; }
    annotations.add(row.id);
    if (!resources.has(String(row.resourceId)) || units.get(String(row.unitId))?.resourceId !== row.resourceId || !positive(row.page) || (resources.get(String(row.resourceId))?.pageCount && Number(row.page) > Number(resources.get(String(row.resourceId))?.pageCount)) || typeof row.text !== 'string' || row.text.length > 100000 || typeof row.comment !== 'string' || row.comment.length > 20000 || typeof row.color !== 'string' || !/^#[a-f\d]{6}$/i.test(row.color) || !['annotation', 'bookmark'].includes(String(row.kind)) || !record(row.data) || JSON.stringify(row.data).length > 1000000 || !timestamp(row.createdAt)) fail('invalid annotation');
    if (row.kind === 'annotation' && (!record(row.data) || !validStudyAnnotationData(row.data, row.id, Number(row.page)))) fail('annotation location does not match its PDF reference');
  }
  return errors;
}

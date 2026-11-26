import { createStore, get, update } from 'idb-keyval';
import type { StudyAnnotation } from './study';

export type PdfAnnotationDraft = { item: StudyAnnotation; deleted: boolean; revision: string };
let store: ReturnType<typeof createStore> | undefined;
export const pdfAnnotationDraftStore = () => store ??= createStore('leetanki-pdf-drafts', 'annotations');
const drafts = pdfAnnotationDraftStore;

export async function readPdfAnnotationDrafts(resourceId: string) {
  return await get<PdfAnnotationDraft[]>(resourceId, drafts()) ?? [];
}

export function writePdfAnnotationDraft(entry: PdfAnnotationDraft) {
  return update<PdfAnnotationDraft[]>(entry.item.resourceId, current =>
    [...(current ?? []).filter(draft => draft.item.id !== entry.item.id), entry], drafts());
}

export function clearPdfAnnotationDraft(entry: PdfAnnotationDraft) {
  return update<PdfAnnotationDraft[]>(entry.item.resourceId, current =>
    (current ?? []).filter(draft => draft.revision !== entry.revision), drafts());
}

import { entries, get, update } from 'idb-keyval';
import { noteDraftStore, type DocumentDraft, type DraftDocument } from './note-autosave';
import { boardDraftStore } from './board-autosave';
import { pdfAnnotationDraftStore, type PdfAnnotationDraft } from './pdf-annotation-drafts';
import { IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, validateBlocks } from './journal';
import { validStudyAnnotationData } from './study';
import { notebookAssetIds, remapNotebookAssets } from './notebook-assets';

export const MAX_DEVICE_RECOVERY_BYTES = 64 * 1024 * 1024;
const captureKey = 'leetanki:quick-capture:v1';
const preferenceKey = /^(?:(?:study|practice|design|notes)-dock-(?:layout|presets):|(?:study|practice|design|notes)-workspace-presentation:|study-source-focus:|study-(?:companion|block-layout):|leetanki:view:(?:pdf-zoom|pdf-position|drawing):)[\w:-]{1,250}$/;
const quickNoteKey = /^study-quick-note:[\w:-]{1,250}$/;
const noteKey = /^(?:imported:)?((?:note|journal|study|board):([\w-]{1,100})):[\w-]{1,100}$/;
const boardKey = /^(?:imported:)?(board:\d+)(?::[\w-]{1,100})?$/;
const resourceKey = /^[a-f0-9-]{36}$/i;

type BoardDraft = { revision: string; scene: Record<string, unknown>; version?: string };
type CaptureDraft = { id: string; title: string; text: string; topicId: string };
type Image = { name: string; type: string; base64: string };
type Capture = CaptureDraft & { image?: Image };

interface DeviceRecovery {
  format: 'leetanki-device-recovery';
  version: 1;
  preferences: [string, string][];
  notes: [string, DocumentDraft<DraftDocument>][];
  boards: [string, BoardDraft][];
  pdfs: [string, PdfAnnotationDraft[]][];
  images: [string, Image][];
  capture?: Capture;
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;

function pairs<T>(value: unknown, valid: (key: string, entry: unknown) => boolean): [string, T][] {
  if (!Array.isArray(value) || value.length > 10_000 || value.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
      typeof pair[0] !== 'string' || !valid(pair[0], pair[1])) || new Set(value.map(pair => pair[0])).size !== value.length) {
    throw new Error('Invalid device recovery entries.');
  }
  return value as [string, T][];
}

function validImage(image: unknown): image is Image {
  if (!object(image) || !text(image.name, 255) || typeof image.type !== 'string' || !IMAGE_MIME_TYPES.includes(image.type) ||
    !text(image.base64, Math.ceil(MAX_IMAGE_BYTES / 3) * 4) || !/^[a-z\d+/]+={0,2}$/i.test(image.base64)) return false;
  try { const size = atob(image.base64).length; return size > 0 && size <= MAX_IMAGE_BYTES; }
  catch { return false; }
}

const imageFile = (image: Image) => new File([Uint8Array.from(atob(image.base64), letter => letter.charCodeAt(0))], image.name, { type: image.type });

export function parseDeviceRecovery(raw: string): DeviceRecovery {
  if (raw.length > MAX_DEVICE_RECOVERY_BYTES) throw new Error('Device recovery file exceeds 64 MB.');
  const value: unknown = JSON.parse(raw);
  if (!object(value) || value.format !== 'leetanki-device-recovery' || value.version !== 1) throw new Error('Choose a LeetAnki device recovery file.');
  const preferences = pairs<string>(value.preferences, (key, entry) => (preferenceKey.test(key) || quickNoteKey.test(key)) && text(entry, 5 * 1024 * 1024));
  const notes = pairs<DocumentDraft<DraftDocument>>(value.notes, (key, entry) => {
    const match = noteKey.exec(key);
    return !!match && object(entry) && text(entry.token, 100) && object(entry.note) && entry.note.id === match[2] &&
      text(entry.note.title, 200) && (entry.note.version === undefined || text(entry.note.version, 200)) &&
      (entry.note.folder === undefined || text(entry.note.folder, 500)) &&
      Array.isArray(entry.note.tags) && entry.note.tags.every(tag => text(tag, 50)) && validateBlocks(entry.note.blocks).ok;
  });
  const boards = pairs<BoardDraft>(value.boards, (key, entry) => boardKey.test(key) && object(entry) && text(entry.revision, 100) &&
    (entry.version === undefined || text(entry.version, 200)) && object(entry.scene));
  const pdfs = pairs<PdfAnnotationDraft[]>(value.pdfs, (key, entry) => resourceKey.test(key) && Array.isArray(entry) &&
    entry.length <= 10_000 && entry.every((draft: unknown) => {
      if (!object(draft) || !text(draft.revision, 100) || typeof draft.deleted !== 'boolean' || !object(draft.item)) return false;
      const item = draft.item;
      return item.resourceId === key && item.kind === 'annotation' && text(item.id, 100) && /^[\w-]+$/.test(item.id) &&
        typeof item.unitId === 'string' && resourceKey.test(item.unitId) && typeof item.page === 'number' && Number.isSafeInteger(item.page) && item.page > 0 &&
        text(item.text, 100_000) && text(item.comment, 20_000) && text(item.createdAt, 50) && Number.isFinite(Date.parse(item.createdAt)) &&
        typeof item.color === 'string' && /^#[a-f\d]{6}$/i.test(item.color) && object(item.data) &&
        JSON.stringify(item.data).length <= 1_000_000 && validStudyAnnotationData(item.data, item.id, item.page);
    }));
  const images = pairs<Image>(value.images, (key, image) => /^[1-9]\d{0,14}$/.test(key) && validImage(image));
  const imageIds = new Set(images.map(([id]) => Number(id)));
  if (notes.some(([, draft]) => [...notebookAssetIds(draft.note.blocks)].some(id => !imageIds.has(id)))) throw new Error('An editor draft references an image missing from the device file.');
  let capture: Capture | undefined;
  if (value.capture !== undefined) {
    const draft = value.capture;
    if (!object(draft) || !text(draft.id, 100) || !text(draft.title, 200) || !text(draft.text, 100_000) || !text(draft.topicId, 100)) throw new Error('Invalid Quick capture draft.');
    capture = { id: draft.id, title: draft.title, text: draft.text, topicId: draft.topicId };
    if (draft.image !== undefined) {
      const image = draft.image;
      if (!validImage(image)) throw new Error('Invalid Quick capture image.');
      capture.image = { name: image.name, type: image.type, base64: image.base64 };
    }
  }
  return { format: 'leetanki-device-recovery', version: 1, preferences, notes, boards, pdfs, capture, images };
}

function dataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function createDeviceRecovery() {
  const preferences = Object.entries(localStorage).filter(([key]) => preferenceKey.test(key) || quickNoteKey.test(key));
  const [notes, boards, pdfs, draft] = await Promise.all([
    entries<string, DocumentDraft<DraftDocument> | undefined>(noteDraftStore()), entries(boardDraftStore()), entries(pdfAnnotationDraftStore()),
    get<CaptureDraft & { image?: File }>(captureKey),
  ]);
  const capture = draft && (draft.title || draft.text || draft.image) ? {
    id: draft.id, title: draft.title, text: draft.text, topicId: draft.topicId,
    ...(draft.image ? { image: { name: draft.image.name, type: draft.image.type, base64: (await dataUrl(draft.image)).split(',')[1] } } : {}),
  } : undefined;
  const noteEntries = notes.filter((entry): entry is [string, DocumentDraft<DraftDocument>] => typeof entry[0] === 'string' && noteKey.test(entry[0]) && !!entry[1]);
  const imageIds = new Set(noteEntries.flatMap(([, draft]) => [...notebookAssetIds(draft.note.blocks)]));
  const images: [string, Image][] = [];
  let imageBytes = 0;
  for (const id of imageIds) {
    const response = await fetch(`/api/assets/${id}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not include editor draft image ${id}.`);
    const blob = await response.blob();
    if (!IMAGE_MIME_TYPES.includes(blob.type) || blob.size > MAX_IMAGE_BYTES) throw new Error(`Invalid editor draft image ${id}.`);
    imageBytes += blob.size;
    if (imageBytes > MAX_DEVICE_RECOVERY_BYTES * 0.75) throw new Error('Device recovery exceeds 64 MB. Save large editor drafts and retry.');
    images.push([String(id), { name: `draft-image-${id}`, type: blob.type, base64: (await dataUrl(blob)).split(',')[1] }]);
  }
  const raw = JSON.stringify({
    format: 'leetanki-device-recovery', version: 1, preferences, capture,
    notes: noteEntries, images,
    boards: boards.filter(([key, item]) => typeof key === 'string' && boardKey.test(key) && item),
    pdfs: pdfs.filter(([key, items]) => typeof key === 'string' && resourceKey.test(key) && Array.isArray(items) && items.length),
  });
  const blob = new Blob([raw], { type: 'application/json' });
  if (blob.size > MAX_DEVICE_RECOVERY_BYTES) throw new Error('Device recovery exceeds 64 MB. Save large editor drafts and retry.');
  parseDeviceRecovery(raw);
  return blob;
}

export async function restoreDeviceRecovery(data: DeviceRecovery, uploadImage: (file: File) => Promise<number>) {
  const imageIds = new Map<number, number>();
  for (const [id, image] of data.images) imageIds.set(Number(id), await uploadImage(imageFile(image)));
  for (const [key, value] of data.preferences) {
    if (!quickNoteKey.test(key) || localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }
  for (const [key, draft] of data.notes) {
    const [, document] = noteKey.exec(key)!;
    const note = { ...draft.note, blocks: draft.note.blocks.map(block => remapNotebookAssets(block, imageIds)) };
    await update<DocumentDraft<DraftDocument>>(`imported:${document}:${draft.token}`, existing => existing ?? { ...draft, note }, noteDraftStore());
  }
  for (const [key, draft] of data.boards) {
    const [, document] = boardKey.exec(key)!;
    await update<BoardDraft>(`imported:${document}:${draft.revision}`, existing => existing ?? draft, boardDraftStore());
  }
  for (const [key, drafts] of data.pdfs) await update<PdfAnnotationDraft[]>(key, existing => {
    const current = existing ?? [];
    const ids = new Set(current.map(draft => draft.item.id));
    return [...current, ...drafts.filter(draft => !ids.has(draft.item.id))];
  }, pdfAnnotationDraftStore());
  if (data.capture) {
    const { image, ...draft } = data.capture;
    const restored = { ...draft, ...(image ? { image: imageFile(image) } : {}) };
    await update<CaptureDraft & { image?: File }>(captureKey, current => current?.title || current?.text || current?.image ? current : restored);
  }
}

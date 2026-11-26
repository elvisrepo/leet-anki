import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { entries, set } from 'idb-keyval';
import { createDeviceRecovery, parseDeviceRecovery, restoreDeviceRecovery } from '../lib/device-recovery';
import { DocumentAutosave, noteDraftStore } from '../lib/note-autosave';
import { clearPdfAnnotationDraft, readPdfAnnotationDrafts, writePdfAnnotationDraft } from '../lib/pdf-annotation-drafts';
import { validStudyAnnotationData } from '../lib/study';

describe('device recovery', () => {
  it('round trips views and remaps draft images while leaving unrelated local storage alone', async () => {
    const view = 'leetanki:view:pdf-zoom:fixture';
    const values = new Map([[view, '2'], ['unrelated', 'local']]);
    vi.stubGlobal('localStorage', Object.assign(Object.fromEntries(values), {
      getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value),
    }));
    const blocks = [{ id: 'image', type: 'image', assetId: 9, caption: '' }];
    const restore = vi.fn(async () => 12);
    const draft = { token: 'draft-1', note: { id: 'device-fixture', title: 'Unsaved notes', blocks, tags: [] } };
    try {
      const backup = parseDeviceRecovery(JSON.stringify({
        format: 'leetanki-device-recovery', version: 1,
        preferences: [[view, '2.5']], notes: [['note:device-fixture:old-tab', draft]], boards: [], pdfs: [],
        images: [['9', { name: 'draft.png', type: 'image/png', base64: 'Ynl0ZXM=' }]],
      }));
      await restoreDeviceRecovery(backup, restore);
      expect(values.get(view)).toBe('2.5');
      expect(values.get('unrelated')).toBe('local');
      expect(restore).toHaveBeenCalledTimes(1);
      const editor = new DocumentAutosave('note:device-fixture:new-tab', 'device-fixture', vi.fn(), vi.fn(), vi.fn());
      expect(await editor.readDraft()).toMatchObject({ note: { blocks: [{ assetId: 12 }] } });
      expect((await entries(noteDraftStore())).some(([key]) => key === 'imported:note:device-fixture:draft-1')).toBe(false);
      await editor.discard('draft-1');
      await set('note:device-fixture:backup-tab', { token: 'draft-2', note: { ...draft.note, blocks: [] } }, noteDraftStore());
      const exported = await createDeviceRecovery();
      expect(parseDeviceRecovery(await exported.text())).toMatchObject({ preferences: [[view, '2']], notes: [['note:device-fixture:backup-tab', { token: 'draft-2' }]] });
    } finally { vi.unstubAllGlobals(); }
  });

  it('keeps a newer pending embedded PDF deletion when an older save completes', async () => {
    const resourceId = '10000000-0000-4000-8000-000000000001';
    const annotation = { id: 'embedded-17', type: 3, pageIndex: 0, rect: { origin: { x: 1, y: 2 }, size: { width: 3, height: 4 } } };
    const item = { id: 'stored-annotation', resourceId, unitId: '20000000-0000-4000-8000-000000000001', page: 1, text: '', comment: '', color: '#ffffff', kind: 'annotation' as const, data: { embeddedId: annotation.id, annotation }, createdAt: '2026-01-01T00:00:00.000Z' };
    const old = { item, deleted: false, revision: 'old' };
    const latest = { item: { ...item, data: { ...item.data, deleted: true } }, deleted: false, revision: 'new' };
    expect(validStudyAnnotationData(latest.item.data, item.id, 1)).toBe(true);
    expect(validStudyAnnotationData({ annotation, deleted: true }, item.id, 1)).toBe(false);
    await writePdfAnnotationDraft(old);
    await writePdfAnnotationDraft(latest);
    await clearPdfAnnotationDraft(old);
    expect(await readPdfAnnotationDrafts(resourceId)).toEqual([latest]);
    await clearPdfAnnotationDraft(latest);
    expect(await readPdfAnnotationDrafts(resourceId)).toEqual([]);
  });
});

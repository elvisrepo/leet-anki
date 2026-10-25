import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentAutosave, documentDraftKey, noteDraftKey, type DraftDocument } from '../lib/note-autosave';

interface EntryDraft extends DraftDocument { entryDate: string; pinned: boolean }
const controllers: DocumentAutosave<EntryDraft>[] = [];
afterEach(() => { controllers.splice(0).forEach((controller) => controller.stop()); });
function draft(): EntryDraft {
  return { id: `journal:${crypto.randomUUID()}`, entryDate: '2026-10-24', title: 'Journal draft', tags: ['reflection'], pinned: true, blocks: [
    { id: 'text', type: 'text', text: 'Work in progress' },
    { id: 'code', type: 'code', code: 'print(42)', language: 'python' },
    { id: 'board', type: 'board', scene: { elements: [{ id: 'image', fileId: 'file' }], files: { file: { dataURL: 'data:image/png;base64,AAEC' } } } },
  ] };
}
function editor(value: EntryDraft, save: ConstructorParameters<typeof DocumentAutosave<EntryDraft>>[2]) {
  const controller = new DocumentAutosave<EntryDraft>(`test:${value.id}`, value.id, save, () => {}, () => {}, 'journal entry');
  controllers.push(controller); return controller;
}

describe('journal draft recovery', () => {
  it('preserves title, date, tags, pin and complete blocks through failed saves and reload recovery', async () => {
    const value = draft(), first = editor(value, async () => ({ ok: false, error: 'Offline' }));
    first.change(value); await first.flush(); first.stop();
    const save = vi.fn(async () => ({ ok: true as const })), next = editor(value, save);
    const cached = (await next.readDraft())!;
    expect(cached.note).toEqual(value);
    next.recover(cached);
    await next.flush(false);
    expect(save).not.toHaveBeenCalled();
    await next.flush();
    expect(save).toHaveBeenCalledWith(value);
    expect(await next.readDraft()).toBeUndefined();
  });

  it('retains rapid metadata changes and retries a rejected request with the latest snapshot', async () => {
    const value = draft();
    const save = vi.fn<ConstructorParameters<typeof DocumentAutosave<EntryDraft>>[2]>().mockRejectedValueOnce(new Error('Disconnected')).mockResolvedValue({ ok: true });
    const controller = editor(value, save);
    controller.change(value);
    const latest = { ...value, tags: ['new-tag'], pinned: false, title: 'Updated journal title' };
    controller.change(latest);
    expect(await controller.flush()).toEqual({ ok: false, error: expect.stringContaining('journal entry') });
    expect((await controller.readDraft())?.note).toEqual(latest);
    await controller.flush();
    expect(save).toHaveBeenLastCalledWith(latest);
  });

  it('uses a separate namespace from notes without changing existing note keys', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    const noteKey = noteDraftKey('1', storage), journalKey = documentDraftKey('journal', '1', storage);
    expect(noteKey).toBe(documentDraftKey('note', '1', storage));
    expect(journalKey).not.toBe(noteKey);
    expect(documentDraftKey('journal', '1', storage)).toBe(journalKey);
  });
  it('keeps journal metadata and new edits locally after a conflict without retrying the stale snapshot', async () => {
    const value = { ...draft(), version: 'base-version' };
    const save = vi.fn(async () => ({ ok: false as const, conflict: true, error: 'Entry changed elsewhere' }));
    const controller = editor(value, save); controller.change(value); await controller.flush();
    const latest = { ...value, title: 'Retain my work', tags: ['unmerged'], pinned: false };
    controller.change(latest); await controller.flush(false); await controller.flush(); controller.stop();
    expect(save).toHaveBeenCalledOnce();
    const reopened = editor(value, save);
    expect((await reopened.readDraft())?.note).toEqual(latest);
    await controller.useSaved(); expect(await controller.readDraft()).toBeUndefined();
  });

});

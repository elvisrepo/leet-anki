import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentAutosave, documentDraftKey, type DraftDocument } from '../lib/note-autosave';

const controllers: DocumentAutosave<DraftDocument>[] = [];
afterEach(() => controllers.splice(0).forEach((controller) => controller.stop()));
function chapter(title: string): DraftDocument {
  return { id: `study:${crypto.randomUUID()}`, title, tags: ['replication'], blocks: [
    { id: 'quote', type: 'text', text: '> Source excerpt\n\n[Book · PDF page 12](/study/book?unit=chapter&page=12)' },
    { id: 'code', type: 'code', language: 'python', code: 'print("experiment")' },
    { id: 'sketch', type: 'board', scene: { elements: [{ id: 'image', fileId: 'file' }], files: { file: { dataURL: 'data:image/png;base64,AAEC' } } } },
  ] };
}
function editor(value: DraftDocument, save: ConstructorParameters<typeof DocumentAutosave<DraftDocument>>[2]) {
  const controller = new DocumentAutosave<DraftDocument>(`test:${value.id}`, value.id, save, () => {}, () => {}, 'study notes');
  controllers.push(controller); return controller;
}

describe('study note draft recovery', () => {
  it('keeps chapter drafts separate and holds recovered citations, drawings, code and tags through automatic flush and unmount', async () => {
    const first = chapter('Replication'), second = chapter('Partitioning');
    const offline = async () => ({ ok: false as const, error: 'Offline' });
    const a = editor(first, offline), b = editor(second, offline);
    a.change(first); b.change(second); await Promise.all([a.flush(), b.flush()]); a.stop(); b.stop();
    const save = vi.fn(async () => ({ ok: true as const }));
    const reopened = editor(first, save), other = editor(second, save);
    const draft = (await reopened.readDraft())!;
    expect(draft.note).toEqual(first);
    expect((await other.readDraft())?.note).toEqual(second);
    reopened.recover(draft); await reopened.flush(false); reopened.stop();
    expect(save).not.toHaveBeenCalled();
    expect((await editor(first, save).readDraft())?.note).toEqual(first);
  });

  it('retries the latest edited recovery snapshot and clears only its own chapter draft', async () => {
    const value = chapter('Chapter'), other = chapter('Other');
    const save = vi.fn<ConstructorParameters<typeof DocumentAutosave<DraftDocument>>[2]>().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ ok: true });
    const controller = editor(value, save), untouched = editor(other, async () => ({ ok: false, error: 'Offline' }));
    untouched.change(other); await untouched.flush();
    controller.change(value); expect((await controller.flush()).ok).toBe(false);
    const recovered = (await controller.readDraft())!; controller.recover(recovered);
    const edited = { ...value, tags: ['quorum'], blocks: [...value.blocks, { id: 'extra', type: 'text' as const, text: 'New insight' }] };
    controller.change(edited); await controller.flush(false);
    expect(save).toHaveBeenLastCalledWith(edited);
    expect(await controller.readDraft()).toBeUndefined();
    expect((await untouched.readDraft())?.note).toEqual(other);
    await untouched.deleted(); expect(await untouched.readDraft()).toBeUndefined();
  });

  it('uses stable per-tab Study keys separate from journals and standalone notes', () => {
    const storage = { getItem: () => 'tab-a', setItem: () => {} };
    expect(documentDraftKey('study', 'chapter', storage)).toBe('study:chapter:tab-a');
    expect(documentDraftKey('study', 'chapter', storage)).not.toBe(documentDraftKey('note', 'chapter', storage));
    expect(documentDraftKey('study', 'chapter', storage)).not.toBe(documentDraftKey('journal', 'chapter', storage));
  });
  it('retains the latest chapter blocks and tags after a conflict while server retries remain paused', async () => {
    const value = { ...chapter('Conflicting chapter'), version: 'base' };
    const save = vi.fn(async () => ({ ok: false as const, conflict: true, error: 'Notes changed elsewhere' }));
    const controller = editor(value, save); controller.change(value); await controller.flush();
    const edited = { ...value, tags: ['preserved'], blocks: [...value.blocks, { id: 'new', type: 'text' as const, text: 'Keep this insight' }] };
    controller.change(edited); await controller.flush(false); await controller.flush(); controller.stop();
    expect(save).toHaveBeenCalledOnce(); expect((await editor(value, save).readDraft())?.note).toEqual(edited);
    await controller.useSaved(); expect(await controller.readDraft()).toBeUndefined();
  });

});

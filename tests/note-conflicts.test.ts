import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoteAutosave, claimDocumentDraftKey, type NoteSaveResult } from '../lib/note-autosave';
import type { KnowledgeNote } from '../lib/knowledge-queries';
const controllers: NoteAutosave[] = [];
afterEach(() => controllers.splice(0).forEach((controller) => controller.stop()));
function note(): KnowledgeNote { return { id: crypto.randomUUID(), title: 'Note', folder: '', tags: [], blocks: [], version: 'base', updatedAt: '2026-10-25T00:00:00Z' }; }
function editor(value: KnowledgeNote, save: (note: KnowledgeNote) => Promise<NoteSaveResult>) {
  const controller = new NoteAutosave(`note:${value.id}:test`, value.id, save, () => {}, () => {});
  controllers.push(controller); return controller;
}
describe('note save conflict handling', () => {
  it('pauses all retries after a conflict while retaining subsequent local edits and reload recovery', async () => {
    const value = note(), save = vi.fn(async () => ({ ok: false as const, conflict: true, error: 'Changed elsewhere' }));
    const controller = editor(value, save); controller.change(value); await controller.flush();
    const edited = { ...value, title: 'Keep my newest work' }; controller.change(edited);
    await controller.flush(false); await controller.flush(); controller.stop();
    expect(save).toHaveBeenCalledOnce();
    expect((await editor(value, save).readDraft())?.note).toEqual(edited);
    await controller.useSaved(); expect(await controller.readDraft()).toBeUndefined();
  });
  it('advances only its own acknowledged version for queued edits, persisting it before the next request', async () => {
    const value = note(); let finish!: (result: NoteSaveResult) => void;
    const first = new Promise<NoteSaveResult>((resolve) => { finish = resolve; });
    const save = vi.fn<(note: KnowledgeNote) => Promise<NoteSaveResult>>().mockReturnValueOnce(first).mockResolvedValue({ ok: false, error: 'Offline' });
    const controller = editor(value, save); controller.change(value); const request = controller.flush();
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    controller.change({ ...value, title: 'Typed during save' }); finish({ ok: true, version: 'next' }); await request;
    expect(save.mock.calls[1][0]).toMatchObject({ title: 'Typed during save', version: 'next' });
    expect((await controller.readDraft())?.note).toMatchObject({ title: 'Typed during save', version: 'next' });
  });
  it.each(['note', 'journal', 'study', 'board'] as const)('gives duplicated %s tabs separate draft keys while preserving reload recovery', async (kind) => {
    const held = new Set<string>();
    const locks = { request: async (name: string, _options: unknown, callback: (lock: object | null) => Promise<void>) => {
      if (held.has(name)) return callback(null);
      held.add(name);
      try { await callback({ name }); } finally { held.delete(name); }
    } } as unknown as Pick<LockManager, 'request'>;
    const makeStorage = () => {
      const values = new Map([['leetanki:note-draft-tab', 'cloned-tab']]);
      return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    };
    const original = makeStorage(), duplicate = makeStorage();
    const first = await claimDocumentDraftKey(kind, 'same-note', original, locks);
    const second = await claimDocumentDraftKey(kind, 'same-note', duplicate, locks);
    expect(first.key).toBe(`${kind}:same-note:cloned-tab`); expect(second.key).not.toBe(first.key);
    first.release(); second.release();
    await vi.waitFor(() => expect(held.size).toBe(0));
    const reloaded = await claimDocumentDraftKey(kind, 'same-note', original, locks);
    expect(reloaded.key).toBe(first.key); reloaded.release();
  });

  it('shares a pending tab-key claim across overlapping mounts without rotating recovery identity', async () => {
    const request = vi.fn(async (_name: string, _options: unknown, callback: (lock: object | null) => Promise<void>) => { await Promise.resolve(); await callback({}); });
    const locks = { request } as unknown as Pick<LockManager, 'request'>;
    const storage = { getItem: () => 'reload-tab', setItem: vi.fn() };
    const first = claimDocumentDraftKey('board', '7', storage, locks);
    const second = claimDocumentDraftKey('board', '7', storage, locks);
    const oldMount = await first; oldMount.release(); const liveMount = await second;
    expect(liveMount.key).toBe('board:7:reload-tab'); expect(request).toHaveBeenCalledOnce(); expect(storage.setItem).not.toHaveBeenCalled();
    liveMount.release();
  });

});

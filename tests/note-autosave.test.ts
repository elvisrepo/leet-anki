import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoteAutosave, noteDraftKey, type NoteSaveState, type NoteSaveResult } from '../lib/note-autosave';
import type { KnowledgeNote } from '../lib/knowledge-queries';

const controllers: NoteAutosave[] = [];
afterEach(() => { controllers.splice(0).forEach((controller) => controller.stop()); vi.restoreAllMocks(); });
function note(): KnowledgeNote {
  return { id: crypto.randomUUID(), title: 'Draft title', folder: 'Systems', tags: ['replication'], updatedAt: '2026-10-24T00:00:00Z', blocks: [
    { id: 'text', type: 'text', text: 'Unsaved explanation' },
    { id: 'code', type: 'code', code: 'print(42)', language: 'python' },
    { id: 'drawing', type: 'board', scene: { elements: [{ id: 'picture', type: 'image', fileId: 'file' }], files: { file: { id: 'file', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAEC', created: 1 } } } },
  ] };
}
function editor(value: KnowledgeNote, save: (note: KnowledgeNote) => Promise<NoteSaveResult>, key = `note:${value.id}:test`) {
  const states: NoteSaveState[] = [];
  const saved = vi.fn();
  const controller = new NoteAutosave(key, value.id, save, (state) => states.push(state), saved);
  controllers.push(controller);
  return { controller, states, saved };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('durable standalone note autosave', () => {
  it('keeps metadata, code and embedded drawing bytes after failure and navigation, and recovers only on request', async () => {
    const value = note();
    const first = editor(value, async () => ({ ok: false, error: 'Offline' }));
    first.controller.change(value);
    expect((await first.controller.flush()).ok).toBe(false);
    expect(first.states.at(-1)).toMatchObject({ status: 'error', error: 'Offline' });
    first.controller.stop();
    const save = vi.fn(async () => ({ ok: true as const }));
    const next = editor(value, save);
    const draft = (await next.controller.readDraft())!;
    expect(draft.note).toEqual(value);
    expect(save).not.toHaveBeenCalled();
    next.controller.recover(draft);
    await next.controller.flush(false); // Hiding or leaving must not save a held recovery.
    expect(save).not.toHaveBeenCalled();
    await next.controller.flush();
    expect(save).toHaveBeenCalledWith(value);
    expect(next.controller.hasPending()).toBe(false);
    expect(await next.controller.readDraft()).toBeUndefined();
  });

  it('retains thrown failures and retries without requiring another edit', async () => {
    const value = note();
    const save = vi.fn<(value: KnowledgeNote) => Promise<NoteSaveResult>>().mockRejectedValueOnce(new Error('Disconnected')).mockResolvedValue({ ok: true });
    const { controller } = editor(value, save);
    controller.change(value);
    expect((await controller.flush()).ok).toBe(false);
    expect(controller.hasPending()).toBe(true);
    expect(await controller.flush()).toEqual({ ok: true });
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('awaits an existing save and retains newer edits when a later request fails', async () => {
    const value = note(), request = deferred<NoteSaveResult>();
    const save = vi.fn<(value: KnowledgeNote) => Promise<NoteSaveResult>>().mockReturnValueOnce(request.promise).mockResolvedValue({ ok: false, error: 'Unavailable' });
    const { controller } = editor(value, save);
    controller.change(value);
    const first = controller.flush(), sameFlight = controller.flush();
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    const latest = { ...value, title: 'Newer title', tags: ['changed'] };
    controller.change(latest);
    request.resolve({ ok: true });
    await Promise.all([first, sameFlight]);
    expect(save.mock.calls.map(([saved]) => saved.title)).toEqual(['Draft title', 'Newer title']);
    expect((await controller.readDraft())?.note).toEqual(latest);
  });

  it('stores a local draft before the server debounce and conditionally discards only its own revision', async () => {
    const value = note(), save = vi.fn(async () => ({ ok: true as const }));
    const { controller } = editor(value, save);
    controller.change(value);
    const earlier = (await controller.readDraft())!;
    expect(save).not.toHaveBeenCalled();
    controller.change({ ...value, title: 'Keep this newer revision' });
    await controller.discard(earlier.token);
    expect((await controller.readDraft())?.note.title).toBe('Keep this newer revision');
    await controller.flush();
  });

  it('warns on browser storage failure and preserves the in-memory copy for retry', async () => {
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('Quota exceeded'); });
    const value = note();
    const save = vi.fn<(value: KnowledgeNote) => Promise<NoteSaveResult>>().mockResolvedValueOnce({ ok: false, error: 'Offline' }).mockResolvedValue({ ok: true });
    const { controller, states } = editor(value, save);
    controller.change(value);
    await controller.flush();
    expect(states.at(-1)).toMatchObject({ status: 'error', localError: expect.stringContaining('Keep this page open') });
    expect(controller.hasPending()).toBe(true);
    await controller.flush();
    expect(save).toHaveBeenLastCalledWith(value);
  });

  it('keeps recovery copies separate between tabs and stable across reloads', async () => {
    const storage = () => { const values = new Map<string, string>(); return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } }; };
    const a = storage(), b = storage(), value = note();
    const keyA = noteDraftKey(value.id, a), keyB = noteDraftKey(value.id, b);
    expect(noteDraftKey(value.id, a)).toBe(keyA);
    expect(keyA).not.toBe(keyB);
    const one = editor(value, async () => ({ ok: false, error: 'Offline' }), keyA).controller;
    const two = editor(value, async () => ({ ok: false, error: 'Offline' }), keyB).controller;
    one.change(value); two.change({ ...value, title: 'Other tab' });
    expect((await one.readDraft())?.note.title).toBe(value.title);
    expect((await two.readDraft())?.note.title).toBe('Other tab');
  });

  it('removes recovery data after an intentional note deletion', async () => {
    const value = note(), { controller } = editor(value, async () => ({ ok: false, error: 'Offline' }));
    controller.change(value);
    await controller.readDraft();
    await controller.deleted();
    expect(await controller.readDraft()).toBeUndefined();
    expect(controller.hasPending()).toBe(false);
  });
});

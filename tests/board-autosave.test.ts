import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardAutosave, type BoardSaveState } from '../lib/board-autosave';
import { drawingScene, readDrawingScene } from '../lib/excalidraw-scene';

function deferred<T>() {
  let resolve!: (result: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const editors: BoardAutosave[] = [];
let problemId = 0;
function editor(id: number, save: ConstructorParameters<typeof BoardAutosave>[1]) {
  const states: BoardSaveState[] = [];
  const autosave = new BoardAutosave(id, save, (state) => states.push(state));
  editors.push(autosave);
  return { autosave, states };
}
afterEach(() => {
  for (const autosave of editors.splice(0)) autosave.stop();
  vi.restoreAllMocks();
});

describe('durable drawing autosave', () => {
  it('recovers failed saves with embedded images after leaving, and clears the draft only after retry succeeds', async () => {
    const id = ++problemId;
    const scene = readDrawingScene({ elements: [{ id: 'image', fileId: 'picture' }], files: {
      picture: { id: 'picture', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAEC', created: 1 },
    } });
    const first = editor(id, async () => ({ ok: false, error: 'Offline' }));
    await first.autosave.restore();
    first.autosave.change(scene);
    expect(await first.autosave.flush()).toEqual({ ok: false, error: 'Offline' });
    expect(first.autosave.hasPending()).toBe(true);
    expect(first.states.at(-1)).toMatchObject({ status: 'error', error: 'Offline' });
    first.autosave.stop();

    const save = vi.fn(async () => ({ ok: true as const }));
    const reopened = editor(id, save);
    expect((await reopened.autosave.restore())?.scene).toEqual(scene);
    await reopened.autosave.flush();
    expect(save).toHaveBeenCalledWith(scene);
    expect(reopened.autosave.hasPending()).toBe(false);
    expect(await editor(id, save).autosave.restore()).toBeUndefined();
  });

  it('retains a thrown request failure for a manual retry without a new edit', async () => {
    const save = vi.fn<ConstructorParameters<typeof BoardAutosave>[1]>()
      .mockRejectedValueOnce(new Error('Network disconnected'))
      .mockResolvedValue({ ok: true });
    const { autosave, states } = editor(++problemId, save);
    autosave.change(drawingScene([{ id: 'shape' }]));
    expect((await autosave.flush()).ok).toBe(false);
    expect(states.at(-1)?.status).toBe('error');
    expect(autosave.hasPending()).toBe(true);
    expect(await autosave.flush()).toEqual({ ok: true });
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('serializes edits during a save and preserves the newest scene when the next save fails', async () => {
    const id = ++problemId;
    const request = deferred<{ ok: true }>();
    const save = vi.fn<ConstructorParameters<typeof BoardAutosave>[1]>()
      .mockReturnValueOnce(request.promise)
      .mockResolvedValue({ ok: false, error: 'Database unavailable' });
    const { autosave } = editor(id, save);
    const earlier = drawingScene([{ id: 'earlier' }]);
    const latest = drawingScene([{ id: 'latest' }]);
    autosave.change(earlier);
    const saving = autosave.flush();
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    autosave.change(latest);
    request.resolve({ ok: true });
    await saving;
    expect(save.mock.calls.map(([scene]) => scene)).toEqual([earlier, latest]);
    expect((await editor(id, async () => ({ ok: true })).autosave.restore())?.scene).toEqual(latest);
  });

  it('does not let an older acknowledgement erase a newer mounted editor draft', async () => {
    const id = ++problemId;
    const request = deferred<{ ok: true }>();
    const first = editor(id, () => request.promise).autosave;
    first.change(drawingScene([{ id: 'old' }]));
    const saving = first.flush();
    const next = editor(id, async () => ({ ok: false, error: 'Offline' })).autosave;
    // Awaiting the read also waits for the first local write transaction.
    await vi.waitFor(async () => expect(await next.restore()).toBeTruthy());
    const scene = drawingScene([{ id: 'new' }]);
    next.change(scene);
    const nextSaving = next.flush();
    request.resolve({ ok: true });
    await Promise.all([saving, nextSaving]);
    expect((await editor(id, async () => ({ ok: true })).autosave.restore())?.scene).toEqual(scene);
  });

  it('recovers an explicit clear as an empty draft rather than resurrecting the previous board', async () => {
    const id = ++problemId;
    const { autosave } = editor(id, async () => ({ ok: false, error: 'Offline' }));
    autosave.change(drawingScene([{ id: 'previous' }]));
    autosave.change(drawingScene([]));
    await autosave.flush();
    expect((await editor(id, async () => ({ ok: true })).autosave.restore())?.scene).toEqual(drawingScene([]));
  });

  it('does not send another stale snapshot from a closed editor after its replacement saves', async () => {
    const id = ++problemId;
    const request = deferred<{ ok: true }>();
    const oldSave = vi.fn(() => request.promise);
    const first = editor(id, oldSave).autosave;
    first.change(drawingScene([{ id: 'first' }]));
    const saving = first.flush();
    await vi.waitFor(() => expect(oldSave).toHaveBeenCalledOnce());
    const unsaved = drawingScene([{ id: 'second' }]);
    first.change(unsaved);
    first.stop();
    const newSave = vi.fn(async () => ({ ok: true as const }));
    const next = editor(id, newSave).autosave;
    await vi.waitFor(async () => expect((await next.restore())?.scene).toEqual(unsaved));
    const newest = drawingScene([{ id: 'replacement' }]);
    next.change(newest);
    const nextSaving = next.flush();
    request.resolve({ ok: true });
    await Promise.all([saving, nextSaving]);
    expect(oldSave).toHaveBeenCalledOnce();
    expect(newSave).toHaveBeenLastCalledWith(newest);
    expect(await editor(id, newSave).autosave.restore()).toBeUndefined();
  });

  it('debounces server saves while keeping a browser draft before the debounce expires', async () => {
    const id = ++problemId;
    const save = vi.fn(async () => ({ ok: true as const }));
    const { autosave } = editor(id, save);
    const scene = drawingScene([{ id: 'draft' }]);
    autosave.change(scene);
    await vi.waitFor(async () => expect((await editor(id, save).autosave.restore())?.scene).toEqual(scene));
    expect(save).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce(), { timeout: 3000 });
    await autosave.flush();
  });

  it('warns when browser storage fails and retains the in-memory scene for retry', async () => {
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('Quota exceeded'); });
    const save = vi.fn<ConstructorParameters<typeof BoardAutosave>[1]>()
      .mockResolvedValueOnce({ ok: false, error: 'Offline' })
      .mockResolvedValue({ ok: true });
    const { autosave, states } = editor(++problemId, save);
    const scene = drawingScene([{ id: 'still-in-memory' }]);
    autosave.change(scene);
    await autosave.flush();
    expect(states.at(-1)).toMatchObject({ status: 'error', localError: expect.stringContaining('Keep this page open') });
    expect(autosave.hasPending()).toBe(true);
    await autosave.flush();
    expect(save).toHaveBeenLastCalledWith(scene);
    expect(states.at(-1)).toEqual({ status: 'saved' });
  });
  it('pauses conflicted saves while retaining complete scenes independently for each tab', async () => {
    const id = ++problemId, keyA = `board:${id}:a`, keyB = `board:${id}:b`;
    const save = vi.fn(async () => ({ ok: false as const, conflict: true, error: 'Changed elsewhere' }));
    const a = new BoardAutosave(id, save, () => {}, { key: keyA, version: 'old' });
    const b = new BoardAutosave(id, save, () => {}, { key: keyB, version: 'old' }); editors.push(a, b);
    const scene = readDrawingScene({ elements: [{ id: 'image', fileId: 'picture' }], files: { picture: { id: 'picture', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAEC', created: 1 } } });
    a.change(scene); await a.flush();
    const edited = { ...scene, elements: [...scene.elements, { id: 'new' }] }; a.change(edited);
    await a.flush(); await a.flush(false); a.stop(); expect(save).toHaveBeenCalledOnce();
    expect(await b.restore()).toBeUndefined();
    const reopened = new BoardAutosave(id, save, () => {}, { key: keyA, version: 'new-server' }); editors.push(reopened);
    expect(await reopened.restore()).toMatchObject({ scene: edited, version: 'old' });
    await reopened.flush(false); reopened.stop(); expect(save).toHaveBeenCalledOnce();
    await reopened.useSaved('latest'); expect(await reopened.restore()).toBeUndefined();
  });

  it('advances queued snapshots to its own acknowledged version before retry/reload', async () => {
    const id = ++problemId, request = deferred<{ ok: true; version: string }>();
    const save = vi.fn<ConstructorParameters<typeof BoardAutosave>[1]>().mockReturnValueOnce(request.promise).mockResolvedValue({ ok: false, error: 'Offline' });
    const a = new BoardAutosave(id, save, () => {}, { version: 'base' }); editors.push(a);
    a.change(drawingScene([{ id: 'first' }])); const saving = a.flush();
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    const newest = drawingScene([{ id: 'newest' }]); a.change(newest); request.resolve({ ok: true, version: 'next' }); await saving;
    expect(save).toHaveBeenLastCalledWith(newest, 'next');
    expect(await editor(id, save).autosave.restore()).toMatchObject({ scene: newest, version: 'next' });
  });

  it('migrates older shared-key drafts without giving them a new server version or autosaving recovery', async () => {
    const id = ++problemId, scene = drawingScene([{ id: 'legacy' }]);
    const old = editor(id, async () => ({ ok: false, error: 'Offline' })).autosave;
    old.change(scene); await old.flush(); old.stop();
    const save = vi.fn(async () => ({ ok: false as const, conflict: true, error: 'Missing base version' }));
    const next = new BoardAutosave(id, save, () => {}, { key: `board:${id}:tab`, version: 'latest-server' }); editors.push(next);
    expect(await next.restore()).toMatchObject({ scene }); await next.flush(false); expect(save).not.toHaveBeenCalled();
    await next.flush(); expect(save).toHaveBeenCalledWith(scene);
    expect(await editor(id, save).autosave.restore()).toBeUndefined();
    expect(await next.restore()).toMatchObject({ scene });
  });

});

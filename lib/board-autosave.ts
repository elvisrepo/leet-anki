import { createStore, get, set, update } from 'idb-keyval';
import { claimImportedDraft, type NoteSaveResult } from './note-autosave';

type SaveResult = NoteSaveResult;
interface Draft { revision: string; scene: unknown; version?: string }
export interface BoardSaveState {
  status: 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
  error?: string;
  localError?: string;
  conflict?: boolean;
}
let store: ReturnType<typeof createStore> | undefined;
export const boardDraftStore = () => store ??= createStore('leetanki-drafts', 'boards');
const draftStore = boardDraftStore;
const keyFor = (id: number) => `board:${id}`;
const localWrites = new Map<string, Promise<void>>();
const saves = new Map<number, Promise<unknown>>();
async function serializeSave<T>(id: number, save: () => Promise<T>): Promise<T> {
  const previous = saves.get(id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(save);
  saves.set(id, next);
  try { return await next; }
  finally { if (saves.get(id) === next) saves.delete(id); }
}

/** Retains the complete scene and its base version until acknowledged. */
export class BoardAutosave {
  private pending: Draft | undefined;
  private inFlight: Promise<SaveResult> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private conflict = false;
  private held = false;
  private canStore = true;
  private key: string;
  private version: string | undefined;
  private state: BoardSaveState = { status: 'idle' };
  constructor(
    private readonly problemId: number,
    private readonly save: (scene: unknown, version?: string) => Promise<SaveResult>,
    private readonly notify: (state: BoardSaveState) => void,
    options: { key?: string; version?: string } = {},
  ) { this.key = options.key ?? keyFor(problemId); this.version = options.version; }
  private publish(next: BoardSaveState) { this.state = next; if (!this.stopped) this.notify(next); }
  async restore(): Promise<Draft | undefined> {
    try {
      await localWrites.get(this.key);
      let draft = await get<Draft>(this.key, draftStore());
      // Keep the old shared-key copy until its complete scene is safely stored under the tab key.
      if (!draft && this.key !== keyFor(this.problemId)) {
        await localWrites.get(keyFor(this.problemId));
        const legacy = await get<Draft>(keyFor(this.problemId), draftStore());
        if (legacy) {
          await set(this.key, legacy, draftStore());
          await update<Draft | undefined>(keyFor(this.problemId), (current) => current?.revision === legacy.revision ? undefined : current, draftStore());
          draft = legacy;
        }
      }
      draft ??= await claimImportedDraft<Draft>(this.key, keyFor(this.problemId), draftStore());
      if (this.stopped) return;
      if (draft) {
        if (typeof draft.revision !== 'string' || typeof draft.scene !== 'object' || draft.scene === null) throw new Error('Invalid draft');
        this.pending = draft; this.version = draft.version; this.held = true;
        this.publish({ status: 'dirty' });
      }
      return draft;
    } catch {
      this.canStore = false;
      this.publish({ status: 'idle', localError: 'Browser draft storage is unavailable. Keep this page open until saved.' });
    }
  }
  change(scene: unknown) {
    if (this.stopped) return;
    const draft: Draft = { revision: crypto.randomUUID(), scene, ...(this.version === undefined ? {} : { version: this.version }) };
    this.pending = draft; this.held = false;
    this.publish({ status: this.conflict ? 'error' : 'dirty', conflict: this.conflict, error: this.conflict ? this.state.error : undefined, localError: this.state.localError });
    this.storeDraft(draft);
    clearTimeout(this.timer);
    if (!this.conflict) this.timer = setTimeout(() => { void this.flush(); }, 1500);
  }
  private storeDraft(draft: Draft) {
    const next = (localWrites.get(this.key) ?? Promise.resolve()).then(async () => {
      if (this.pending !== draft || !this.canStore) return;
      try { await set(this.key, draft, draftStore()); this.publish({ ...this.state, localError: undefined }); }
      catch { this.publish({ ...this.state, localError: 'Could not keep a browser draft. Keep this page open until saved.' }); }
    });
    localWrites.set(this.key, next);
    void next.then(() => { if (localWrites.get(this.key) === next) localWrites.delete(this.key); });
  }
  async flush(explicit = true): Promise<SaveResult> {
    if (this.conflict) return { ok: false, conflict: true, error: this.state.error ?? 'Resolve the drawing conflict before saving.' };
    if (this.held && !explicit) return { ok: true };
    this.held = false;
    clearTimeout(this.timer);
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.savePending();
    try { return await this.inFlight; } finally { this.inFlight = undefined; }
  }
  private async discard(revision: string) {
    await localWrites.get(this.key);
    await update<Draft | undefined>(this.key, (current) => current?.revision === revision ? undefined : current, draftStore());
  }
  private async savePending(): Promise<SaveResult> {
    while (this.pending) {
      const draft = this.pending;
      await localWrites.get(this.key);
      this.publish({ status: 'saving', localError: this.state.localError });
      let result: SaveResult;
      try { result = await serializeSave(this.problemId, () => draft.version === undefined ? this.save(draft.scene) : this.save(draft.scene, draft.version)); }
      catch { result = { ok: false, error: 'Could not save the board. Check your connection and retry.' }; }
      if (!result.ok) {
        this.conflict = Boolean(result.conflict);
        this.publish({ status: 'error', error: result.error, conflict: result.conflict, localError: this.state.localError }); return result;
      }
      try { await this.discard(draft.revision); } catch { /* Retain recovery copy if cleanup fails. */ }
      if (this.pending === draft) this.pending = undefined;
      if (result.version) {
        this.version = result.version;
        if (this.pending) { this.pending = { ...this.pending, version: result.version }; this.storeDraft(this.pending); }
      }
      if (this.stopped && this.pending) return { ok: true };
    }
    this.publish({ status: 'saved' }); return { ok: true };
  }
  async useSaved(version: string) {
    clearTimeout(this.timer); await this.inFlight;
    if (this.pending) await this.discard(this.pending.revision);
    this.pending = undefined; this.version = version; this.conflict = false; this.held = false;
    this.publish({ status: 'idle' });
  }
  hasPending() { return Boolean(this.pending); }
  stop() {
    if (this.stopped) return;
    this.stopped = true; clearTimeout(this.timer);
    if (this.pending) void this.flush(false);
  }
}

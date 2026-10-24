import { createStore, get, set, update } from 'idb-keyval';

type SaveResult = { ok: true } | { ok: false; error: string };
interface Draft { revision: string; scene: unknown }
export interface BoardSaveState {
  status: 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
  error?: string;
  localError?: string;
}

// Lazy initialization keeps this safe to import during server rendering.
let store: ReturnType<typeof createStore> | undefined;
const draftStore = () => store ??= createStore('leetanki-drafts', 'boards');
const keyFor = (id: number) => `board:${id}`;

// A previous mounted editor may still be finishing a request. Serialize writes
// per board across instances so an older request cannot land after a newer one.
const saves = new Map<number, Promise<unknown>>();
async function serializeSave<T>(id: number, save: () => Promise<T>): Promise<T> {
  const previous = saves.get(id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(save);
  saves.set(id, next);
  try { return await next; }
  finally { if (saves.get(id) === next) saves.delete(id); }
}

/** Retains the latest scene until acknowledged, including Excalidraw files. */
export class BoardAutosave {
  private pending: Draft | undefined;
  private localWrites: Promise<void> = Promise.resolve();
  private inFlight: Promise<SaveResult> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private state: BoardSaveState = { status: 'idle' };

  constructor(
    private readonly problemId: number,
    private readonly save: (scene: unknown) => Promise<SaveResult>,
    private readonly notify: (state: BoardSaveState) => void,
  ) {}

  private publish(next: BoardSaveState) {
    this.state = next;
    if (!this.stopped) this.notify(next);
  }

  async restore(): Promise<Draft | undefined> {
    try {
      const draft = await get<Draft>(keyFor(this.problemId), draftStore());
      if (this.stopped) return;
      if (draft) {
        this.pending = draft;
        this.publish({ status: 'dirty' });
      }
      return draft;
    } catch {
      this.publish({ status: 'idle', localError: 'Browser draft storage is unavailable. Keep this page open until saved.' });
    }
  }

  change(scene: unknown) {
    const draft: Draft = { revision: crypto.randomUUID(), scene };
    this.pending = draft;
    this.publish({ status: 'dirty', localError: this.state.localError });
    // Persist immediately; only the server write is debounced. This chain stays
    // alive after unmount so navigation does not discard queued local writes.
    this.localWrites = this.localWrites.then(async () => {
      // Coalesce queued pointer-move snapshots while a large image is writing.
      if (this.pending !== draft) return;
      try {
        await set(keyFor(this.problemId), draft, draftStore());
        this.publish({ ...this.state, localError: undefined });
      } catch {
        this.publish({ ...this.state, localError: 'Could not keep a browser draft. Keep this page open until saved.' });
      }
    });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush(); }, 1500);
  }

  async flush(): Promise<SaveResult> {
    clearTimeout(this.timer);
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.savePending();
    try { return await this.inFlight; }
    finally { this.inFlight = undefined; }
  }

  private async savePending(): Promise<SaveResult> {
    while (this.pending) {
      const draft = this.pending;
      await this.localWrites;
      this.publish({ status: 'saving', localError: this.state.localError });
      let result: SaveResult;
      try {
        result = await serializeSave(this.problemId, () => this.save(draft.scene));
      } catch {
        result = { ok: false, error: 'Could not save the board. Check your connection and retry.' };
      }
      if (!result.ok) {
        this.publish({ status: 'error', error: result.error, localError: this.state.localError });
        return result;
      }
      // An acknowledgement for an older scene must not remove a newer draft,
      // even if that draft was written by a newly mounted editor.
      try {
        await update<Draft | undefined>(keyFor(this.problemId), (current) => current?.revision === draft.revision ? undefined : current, draftStore());
      } catch { /* Keep the recoverable copy when cleanup is unavailable. */ }
      if (this.pending === draft) this.pending = undefined;
      // A replacement editor may now own a newer scene. Leave any additional
      // snapshot from the closed editor in recovery storage instead of sending
      // it after that replacement editor's request.
      if (this.stopped && this.pending) return { ok: true };
    }
    this.publish({ status: 'saved' });
    return { ok: true };
  }

  hasPending() { return Boolean(this.pending); }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    // Best effort server flush; the IndexedDB draft survives a failed request.
    if (this.pending) void this.flush();
  }
}

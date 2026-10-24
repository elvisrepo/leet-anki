import { createStore, get, set, update } from 'idb-keyval';
import type { KnowledgeNote } from './knowledge-queries';

export type NoteSaveResult = { ok: true } | { ok: false; error: string };
export interface NoteDraft { token: string; note: KnowledgeNote }
export interface NoteSaveState {
  status: 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
  error?: string;
  localError?: string;
}
let store: ReturnType<typeof createStore> | undefined;
const drafts = () => store ??= createStore('leetanki-note-drafts', 'notes');
const localWrites = new Map<string, Promise<void>>();
const serverWrites = new Map<string, Promise<NoteSaveResult>>();

/** Separate tabs keep separate recoverable copies; sessionStorage survives reload. */
export function noteDraftKey(id: string, storage: Pick<Storage, 'getItem' | 'setItem'>): string {
  const name = 'leetanki:note-draft-tab';
  let tab = storage.getItem(name);
  if (!tab) { tab = crypto.randomUUID(); storage.setItem(name, tab); }
  return `note:${id}:${tab}`;
}

export class NoteAutosave {
  private pending: NoteDraft | undefined;
  private inFlight: Promise<NoteSaveResult> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private held = false;
  private canStore = true;
  private state: NoteSaveState = { status: 'idle' };
  constructor(
    readonly key: string,
    private readonly id: string,
    private readonly save: (note: KnowledgeNote) => Promise<NoteSaveResult>,
    private readonly notify: (state: NoteSaveState) => void,
    private readonly saved: () => void,
  ) {}
  private publish(state: NoteSaveState) { this.state = state; if (!this.stopped) this.notify(state); }

  async readDraft(): Promise<NoteDraft | undefined> {
    try {
      await localWrites.get(this.key);
      const draft = await get<NoteDraft>(this.key, drafts());
      this.canStore = true;
      if (!draft) return;
      if (draft.note?.id !== this.id || typeof draft.token !== 'string' || typeof draft.note.title !== 'string' || typeof draft.note.folder !== 'string' || !Array.isArray(draft.note.blocks) || !Array.isArray(draft.note.tags)) throw new Error();
      return draft;
    } catch {
      this.canStore = false;
      this.publish({ status: 'idle', localError: 'Could not read browser drafts. Keep this page open until changes are saved.' });
    }
  }

  /** Recover into the editor first; no server write until Save now or another edit. */
  recover(draft: NoteDraft) {
    this.pending = draft;
    this.held = true;
    this.publish({ status: 'dirty' });
  }
  change(note: KnowledgeNote) {
    if (this.stopped) return;
    const draft = { token: crypto.randomUUID(), note };
    this.pending = draft;
    this.held = false;
    this.publish({ status: 'dirty', localError: this.state.localError });
    const next = (localWrites.get(this.key) ?? Promise.resolve()).then(async () => {
      if (this.pending !== draft) return;
      if (!this.canStore) return; // Preserve any unread recovery copy on storage errors.
      try {
        await set(this.key, draft, drafts());
        this.publish({ ...this.state, localError: undefined });
      } catch {
        this.publish({ ...this.state, localError: 'Could not keep a browser draft. Keep this page open until saved.' });
      }
    });
    localWrites.set(this.key, next);
    void next.then(() => { if (localWrites.get(this.key) === next) localWrites.delete(this.key); });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush(); }, 900);
  }
  async discard(token: string) {
    await localWrites.get(this.key);
    await update<NoteDraft | undefined>(this.key, (current) => current?.token === token ? undefined : current, drafts());
  }
  async flush(explicit = true): Promise<NoteSaveResult> {
    if (this.held && !explicit) return { ok: true };
    this.held = false;
    clearTimeout(this.timer);
    if (this.inFlight) return this.inFlight;
    if (!this.pending) return { ok: true };
    this.inFlight = this.savePending();
    try { return await this.inFlight; } finally { this.inFlight = undefined; }
  }
  private async savePending(): Promise<NoteSaveResult> {
    while (this.pending) {
      const draft = this.pending;
      await localWrites.get(this.key);
      this.publish({ status: 'saving', localError: this.state.localError });
      const previous = serverWrites.get(this.id) ?? Promise.resolve({ ok: true } as const);
      const request = previous.catch(() => ({ ok: true } as const)).then(async () => {
        try { return await this.save(draft.note); }
        catch { return { ok: false as const, error: 'Could not save the note. Check your connection and retry.' }; }
      });
      serverWrites.set(this.id, request);
      const result = await request;
      if (serverWrites.get(this.id) === request) serverWrites.delete(this.id);
      if (!result.ok) {
        this.publish({ status: 'error', error: result.error, localError: this.state.localError });
        return result;
      }
      try { await this.discard(draft.token); } catch { /* Retain a recovery copy when cleanup fails. */ }
      if (this.pending === draft) this.pending = undefined;
      this.saved();
      if (this.stopped && this.pending) return { ok: true };
    }
    this.publish({ status: 'saved' });
    return { ok: true };
  }
  hasPending() { return Boolean(this.pending); }
  async deleted() {
    clearTimeout(this.timer);
    this.stopped = true;
    await this.inFlight;
    this.pending = undefined;
    await localWrites.get(this.key);
    await update<NoteDraft | undefined>(this.key, () => undefined, drafts());
  }
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.pending) void this.flush(false);
  }
}

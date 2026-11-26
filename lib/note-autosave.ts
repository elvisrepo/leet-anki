import { hasPendingRichTextUploads, waitForRichTextUploads } from './pending-rich-text-uploads';
import { createStore, get, promisifyRequest, set, update } from 'idb-keyval';
import type { KnowledgeNote } from './knowledge-queries';
import type { JournalBlock } from './journal';

export type NoteSaveResult = { ok: true; version?: string } | { ok: false; error: string; conflict?: boolean };
export interface DraftDocument { id: string; title: string; blocks: JournalBlock[]; tags: string[]; version?: string }
export interface DocumentDraft<T extends DraftDocument> { token: string; note: T }
export type NoteDraft = DocumentDraft<KnowledgeNote>;
export interface NoteSaveState {
  status: 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
  error?: string;
  localError?: string;
  conflict?: boolean;
}
let store: ReturnType<typeof createStore> | undefined;
export const noteDraftStore = () => store ??= createStore('leetanki-note-drafts', 'notes');
const drafts = noteDraftStore;
export async function claimImportedDraft<T>(key: string, document: string, storeProvider: ReturnType<typeof createStore>): Promise<T | undefined> {
  const prefix = `imported:${document}:`;
  return storeProvider('readwrite', async store => {
    const completed = promisifyRequest(store.transaction);
    try {
      const current = await promisifyRequest(store.get(key)) as T | undefined;
      if (current) return current;
      const imported = await promisifyRequest(store.openCursor(IDBKeyRange.bound(prefix, prefix + '\uffff')));
      if (!imported) return;
      const draft = imported.value as T;
      store.put(draft, key);
      imported.delete();
      return draft;
    } finally { await completed; }
  });
}
const localWrites = new Map<string, Promise<void>>();
const serverWrites = new Map<string, Promise<NoteSaveResult>>();

/** Separate tabs keep separate recoverable copies; sessionStorage survives reload. */
export function noteDraftKey(id: string, storage: Pick<Storage, 'getItem' | 'setItem'>): string {
  return documentDraftKey('note', id, storage);
}
export function documentDraftKey(kind: 'note' | 'journal' | 'study' | 'board', id: string, storage: Pick<Storage, 'getItem' | 'setItem'>): string {
  const name = 'leetanki:note-draft-tab';
  let tab = storage.getItem(name);
  if (!tab) { tab = crypto.randomUUID(); storage.setItem(name, tab); }
  return `${kind}:${id}:${tab}`;
}

/** Duplicating a tab clones sessionStorage. Claim its key so live tabs cannot share a draft. */
export async function claimNoteDraftKey(id: string, storage: Pick<Storage, 'getItem' | 'setItem'>, locks?: Pick<LockManager, 'request'>) {
  return claimDocumentDraftKey('note', id, storage, locks);
}
type DraftKeyClaim = { key: string; release: () => void };
const draftKeyClaims = new WeakMap<object, Map<string, { count: number; promise: Promise<DraftKeyClaim> }>>();
/** Share overlapping mounts in one document; separate browser tabs have separate registries. */
export function claimDocumentDraftKey(kind: 'note' | 'journal' | 'study' | 'board', id: string, storage: Pick<Storage, 'getItem' | 'setItem'>, locks?: Pick<LockManager, 'request'>): Promise<DraftKeyClaim> {
  let claims = draftKeyClaims.get(storage);
  if (!claims) { claims = new Map(); draftKeyClaims.set(storage, claims); }
  const name = `${kind}:${id}`, registry = claims;
  let entry = registry.get(name);
  if (!entry) { entry = { count: 0, promise: acquireDocumentDraftKey(kind, id, storage, locks) }; registry.set(name, entry); }
  const shared = entry; shared.count++;
  return shared.promise.then((claim) => {
    let released = false;
    return { key: claim.key, release: () => {
      if (released) return; released = true; shared.count--;
      queueMicrotask(() => { if (shared.count === 0 && registry.get(name) === shared) { registry.delete(name); claim.release(); } });
    } };
  }, (error) => { if (registry.get(name) === shared) registry.delete(name); throw error; });
}
async function acquireDocumentDraftKey(kind: 'note' | 'journal' | 'study' | 'board', id: string, storage: Pick<Storage, 'getItem' | 'setItem'>, locks?: Pick<LockManager, 'request'>) {
  let key = documentDraftKey(kind, id, storage);
  if (!locks) return { key, release: () => {} };
  for (let attempt = 0; attempt < 3; attempt++) {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const acquired = await new Promise<boolean>((resolve, reject) => {
      void locks.request(`leetanki-draft:${key}`, { ifAvailable: true }, async (lock) => {
        resolve(Boolean(lock));
        if (lock) await held;
      }).catch(reject);
    });
    if (acquired) return { key, release };
    storage.setItem('leetanki:note-draft-tab', crypto.randomUUID());
    key = documentDraftKey(kind, id, storage);
  }
  throw new Error('Could not claim a separate browser draft');
}

export class DocumentAutosave<T extends DraftDocument> {
  private pending: DocumentDraft<T> | undefined;
  private inFlight: Promise<NoteSaveResult> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private held = false;
  private conflict = false;
  private canStore = true;
  private state: NoteSaveState = { status: 'idle' };
  constructor(
    readonly key: string,
    private readonly id: string,
    private readonly save: (note: T) => Promise<NoteSaveResult>,
    private readonly notify: (state: NoteSaveState) => void,
    private readonly saved: (version?: string) => void,
    private readonly label = 'note',
  ) {}
  private publish(state: NoteSaveState) { this.state = state; if (!this.stopped) this.notify(state); }

  async readDraft(): Promise<DocumentDraft<T> | undefined> {
    try {
      await localWrites.get(this.key);
      const draft = await get<DocumentDraft<T>>(this.key, drafts()) ??
        await claimImportedDraft<DocumentDraft<T>>(this.key, this.key.slice(0, this.key.lastIndexOf(':')), drafts());
      this.canStore = true;
      if (!draft) return;
      if (draft.note?.id !== this.id || typeof draft.token !== 'string' || typeof draft.note.title !== 'string' || ('folder' in draft.note && typeof draft.note.folder !== 'string') || !Array.isArray(draft.note.blocks) || !Array.isArray(draft.note.tags)) throw new Error();
      return draft;
    } catch {
      this.canStore = false;
      this.publish({ status: 'idle', localError: 'Could not read browser drafts. Keep this page open until changes are saved.' });
    }
  }

  /** Recover into the editor first; no server write until Save now or another edit. */
  recover(draft: DocumentDraft<T>) {
    this.pending = draft;
    this.held = true;
    this.publish({ status: 'dirty' });
  }
  change(note: T) {
    if (this.stopped) return;
    const draft = { token: crypto.randomUUID(), note };
    this.pending = draft;
    this.held = false;
    this.publish({ status: this.conflict ? 'error' : 'dirty', error: this.conflict ? this.state.error : undefined, conflict: this.conflict, localError: this.state.localError });
    this.storeDraft(draft);
    clearTimeout(this.timer);
    if (!this.conflict) this.timer = setTimeout(() => { void this.flush(); }, 900);
  }
  private storeDraft(draft: DocumentDraft<T>) {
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
  }
  async discard(token: string) {
    await localWrites.get(this.key);
    await update<DocumentDraft<T> | undefined>(this.key, (current) => current?.token === token ? undefined : current, drafts());
  }
  async flush(explicit = true): Promise<NoteSaveResult> {
    if (hasPendingRichTextUploads() && !await waitForRichTextUploads()) return { ok: false, error: 'An image upload failed. Add the image again or save without it.' };
    if (this.conflict) return { ok: false, conflict: true, error: this.state.error ?? 'Resolve the conflicting note before saving.' };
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
        catch { return { ok: false as const, error: `Could not save the ${this.label}. Check your connection and retry.` }; }
      });
      serverWrites.set(this.id, request);
      const result = await request;
      if (serverWrites.get(this.id) === request) serverWrites.delete(this.id);
      if (!result.ok) {
        this.conflict = Boolean(result.conflict);
        this.publish({ status: 'error', error: result.error, conflict: result.conflict, localError: this.state.localError });
        return result;
      }
      try { await this.discard(draft.token); } catch { /* Retain a recovery copy when cleanup fails. */ }
      if (this.pending === draft) this.pending = undefined;
      if (result.version && this.pending) {
        this.pending = { ...this.pending, note: { ...this.pending.note, version: result.version } };
        this.storeDraft(this.pending);
      }
      this.saved(result.version);
      if (this.stopped && this.pending) return { ok: true };
    }
    this.publish({ status: 'saved' });
    return { ok: true };
  }
  /** Explicitly discard pending edits after loading latest or saving a separate copy. */
  async useSaved() {
    clearTimeout(this.timer);
    await this.inFlight;
    if (this.pending) await this.discard(this.pending.token);
    this.pending = undefined; this.conflict = false; this.held = false;
    this.publish({ status: 'idle' });
  }
  hasPending() { return Boolean(this.pending); }
  async deleted() {
    clearTimeout(this.timer);
    this.stopped = true;
    await this.inFlight;
    this.pending = undefined;
    await localWrites.get(this.key);
    await update<DocumentDraft<T> | undefined>(this.key, () => undefined, drafts());
  }
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.pending) void this.flush(false);
  }
}

/** Compatibility wrapper: existing note drafts keep their original keys/payloads. */
export class NoteAutosave extends DocumentAutosave<KnowledgeNote> {}

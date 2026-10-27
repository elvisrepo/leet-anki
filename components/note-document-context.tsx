'use client';

import { insertNotebookBlock } from '@/lib/notebook-blocks';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteNote, saveNote, loadNoteDraftCards, loadLatestNote, copyNoteDraft } from '@/app/notes/actions';
import { type JournalEditorActions } from './journal-editor';
import { notifyKnowledgeChanged, useKnowledge } from './knowledge-context';
import type { KnowledgeNote } from '@/lib/knowledge-queries';
import type { ProblemCard } from '@/lib/queries';
import { NoteAutosave, claimNoteDraftKey, type NoteDraft } from '@/lib/note-autosave';

interface NoteDocumentState {
  note: KnowledgeNote;
  editorEpoch: number;
  tagText: string;
  knownTags: string[];
  tagPrefix: string;
  cards: Record<number, ProblemCard>;
  actions: JournalEditorActions;
  status: string;
  error: string;
  deleting: boolean;
  conflict: boolean;
  resolving: boolean;
  loadLatest: () => Promise<void>;
  keepDraft: () => Promise<void>;
  ready: boolean;
  recovery: NoteDraft | null;
  localError: string;
  restoreDraft: () => void;
  discardDraft: () => Promise<void>;
  flush: () => Promise<import('@/lib/note-autosave').NoteSaveResult>;
  remove: () => Promise<void>;
  changeTitle: (title: string) => void;
  changeFolder: (folder: string) => void;
  changeTags: (text: string) => void;
}
const NoteDocumentContext = createContext<NoteDocumentState | null>(null);
export function useNoteDocument() { return useContext(NoteDocumentContext); }

export function NoteDocumentProvider({ note, initialCards, children }: { note: KnowledgeNote; initialCards: ProblemCard[]; children: React.ReactNode }) {
  const router = useRouter();
  const { documents } = useKnowledge();
  const [value, setValue] = useState(note);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const [savedAt, setSavedAt] = useState(note.updatedAt);
  const [status, setStatus] = useState('Checking browser drafts…');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false), [resolving, setResolving] = useState(false);
  const resolvingRef = useRef(false), copyId = useRef<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState<NoteDraft | null>(null);
  const [localError, setLocalError] = useState('');
  const saver = useRef<NoteAutosave | null>(null);
  const readyRef = useRef(false), recoveryRef = useRef<NoteDraft | null>(null), deletingRef = useRef(false);
  const [folderDraft, setFolderDraft] = useState<{ value: string; base: string } | null>(null);
  const folderValue = folderDraft && folderDraft.base === note.folder ? folderDraft.value : note.folder;
  const [tagText, setTagText] = useState(note.tags.join(', '));
  const knownTags = [...new Set(documents.flatMap((doc) => doc.tags))].sort();
  const tagPrefix = tagText.includes(',') ? tagText.slice(0, tagText.lastIndexOf(',') + 1) + ' ' : '';
  const current = useRef(note);
  useEffect(() => { current.current = { ...current.current, folder: folderValue }; }, [folderValue]);
  const flush = useCallback(async () => {
    if (recoveryRef.current) return { ok: false as const, error: 'Resolve draft recovery first.' };
    return await saver.current?.flush() ?? { ok: true as const };
  }, []);
  useEffect(() => {
    let active = true;
    let cleanup = () => {};
    const initialize = async () => {
      let claim: { key: string; release: () => void };
      try { claim = await claimNoteDraftKey(note.id, window.sessionStorage, navigator.locks); }
      catch {
        // A unique fallback prevents live tabs sharing drafts when storage is unavailable.
        claim = { key: `note:${note.id}:fallback:${crypto.randomUUID()}`, release: () => {} };
        if (active) setLocalError('Could not retain a tab identity for recovery. Keep this page open until saved.');
      }
      if (!active) { claim.release(); return; }
      const controller = new NoteAutosave(claim.key, note.id, saveNote, (state) => {
        if (!active) return;
        setStatus(state.conflict ? 'Conflicting changes · draft kept' : ({ idle: 'Autosaves', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved ✓', error: 'Save failed' })[state.status]);
        setConflict(Boolean(state.conflict));
        setError(state.error ?? ''); setLocalError(state.localError ?? '');
      }, (version) => {
        if (version) current.current = { ...current.current, version };
        if (active) setSavedAt(new Date().toISOString());
        notifyKnowledgeChanged();
      });
      saver.current = controller;
      const automatic = () => { if (!recoveryRef.current) void controller.flush(false); };
      const hide = () => { if (document.visibilityState === 'hidden') automatic(); };
      const warn = (event: BeforeUnloadEvent) => { if (controller.hasPending()) { event.preventDefault(); event.returnValue = ''; } };
      document.addEventListener('visibilitychange', hide);
      window.addEventListener('online', automatic); window.addEventListener('pagehide', automatic); window.addEventListener('beforeunload', warn);
      cleanup = () => {
        controller.stop(); claim.release();
        document.removeEventListener('visibilitychange', hide);
        window.removeEventListener('online', automatic); window.removeEventListener('pagehide', automatic); window.removeEventListener('beforeunload', warn);
      };
      const draft = await controller.readDraft();
      if (!active) return;
      if (draft) { recoveryRef.current = draft; setRecovery(draft); setStatus('Unsaved browser draft found'); }
      else setStatus('Autosaves');
      readyRef.current = true; setReady(true);
    };
    void initialize();
    return () => { active = false; readyRef.current = false; cleanup(); };
  }, [note.id]);
  const restoreDraft = () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    current.current = draft.note; setValue(draft.note); setEditorEpoch((before) => before + 1); setTagText(draft.note.tags.join(', '));
    setFolderDraft({ value: draft.note.folder, base: note.folder });
    recoveryRef.current = null; setRecovery(null);
    saver.current.recover(draft);
    setStatus('Draft restored · not saved');
    const ids = draft.note.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []);
    if (ids.length) void loadNoteDraftCards(ids).then((rows) => setCards((before) => ({ ...before, ...Object.fromEntries(rows.map((card) => [card.id, card])) }))).catch(() => setLocalError('Linked problem details could not load. Reopen this note when online; your draft is retained.'));
  };
  const discardDraft = async () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    try {
      await saver.current.discard(draft.token);
      recoveryRef.current = null; setRecovery(null); setStatus('Autosaves'); setError('');
    } catch { setError('Could not discard the browser draft. Try again.'); }
  };
  const change = (patch: Partial<KnowledgeNote>) => {
    if (!readyRef.current || recoveryRef.current || deletingRef.current || resolvingRef.current) return false;
    copyId.current = null;
    current.current = { ...current.current, folder: folderValue, ...patch };
    setValue(current.current);
    saver.current?.change(current.current);
    return true;
  };
  const loadLatest = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      const latest = await loadLatestNote(note.id);
      if (!latest) { setError('The saved note was deleted. Keep your draft as a copy to recover it.'); return; }
      const ids = latest.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []);
      const rows = ids.length ? await loadNoteDraftCards(ids) : [];
      await saver.current?.useSaved();
      current.current = latest; setValue(latest); setEditorEpoch((before) => before + 1); setSavedAt(latest.updatedAt); setTagText(latest.tags.join(', '));
      setFolderDraft({ value: latest.folder, base: note.folder });
      setCards(Object.fromEntries(rows.map((card) => [card.id, card]))); setConflict(false); setError('');
      notifyKnowledgeChanged();
    } catch { setError('Could not load the latest note. Your draft is retained; try again.'); }
    finally { resolvingRef.current = false; setResolving(false); }
  };
  const keepDraft = async () => {
    if (resolvingRef.current) return;
    resolvingRef.current = true; setResolving(true);
    try {
      copyId.current ??= crypto.randomUUID();
      const result = await copyNoteDraft({ ...current.current, id: copyId.current });
      if (!result.ok) { setError(result.error); return; }
      await saver.current?.useSaved();
      notifyKnowledgeChanged(); router.push(`/notes/${result.id}`); router.refresh();
    } catch { setError('Could not finish keeping the copy. Your browser draft is retained; try again.'); }
    finally { resolvingRef.current = false; setResolving(false); }
  };
  const actions: JournalEditorActions = {
    setTitle: (title) => change({ title }),
    insertBlock: (id, position, block) => {
      const next = insertNotebookBlock(current.current.blocks, id, position, block);
      return next ? change({ blocks: next }) : false;
    },
    addBlock: (block) => change({ blocks: [...current.current.blocks, block] }),
    updateBlock: (id, updater) => change({ blocks: current.current.blocks.map((block) => block.id === id ? updater(block) : block) }),
    removeBlock: (id) => change({ blocks: current.current.blocks.filter((block) => block.id !== id) }),
    moveBlock: (id, direction) => {
      const next = [...current.current.blocks];
      const index = next.findIndex((block) => block.id === id), target = index + direction;
      if (index < 0 || target < 0 || target >= next.length) return;
      [next[index], next[target]] = [next[target], next[index]];
      change({ blocks: next });
    },
    discoverCards: (discovered) => setCards((prev) => ({ ...prev, ...Object.fromEntries(discovered.map((card) => [card.id, card])) })),
  };
  const remove = async () => {
    if (resolvingRef.current) return;
    if (!window.confirm('Move this note to Trash? You can restore it later.')) return;
    setDeleting(true);
    deletingRef.current = true;
    try {
      const saved = await flush();
      if (!saved.ok) { setError('Save or keep your draft as a copy before moving this note to Trash.'); setDeleting(false); deletingRef.current = false; return; }
      const result = await deleteNote(note.id, current.current.version);
      if (result.ok) { await saver.current?.deleted().catch(() => {}); notifyKnowledgeChanged(); router.push('/notes'); router.refresh(); }
      else { setConflict(Boolean(result.conflict)); setError(result.error ?? 'Could not move to Trash'); setDeleting(false); deletingRef.current = false; }
    } catch { setError('Could not delete the note. Try again.'); setDeleting(false); deletingRef.current = false; }
  };
  return <NoteDocumentContext.Provider value={{ editorEpoch, note: { ...value, folder: folderValue, updatedAt: savedAt }, tagText, knownTags, tagPrefix, cards, actions, status, error, deleting, conflict, resolving, loadLatest, keepDraft, ready, recovery, localError, restoreDraft, discardDraft, flush, remove,
    changeTitle: (title: string) => change({ title }),
    changeFolder: (folder: string) => { if (!readyRef.current || recoveryRef.current || deletingRef.current || resolvingRef.current) return; setFolderDraft({ value: folder, base: note.folder }); change({ folder }); },
    changeTags: (text: string) => { if (!readyRef.current || recoveryRef.current || deletingRef.current || resolvingRef.current) return; setTagText(text); change({ tags: text.split(',').map((tag) => tag.trim()).filter(Boolean) }); },
  }}>{children}</NoteDocumentContext.Provider>;
}

'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteNote, saveNote, loadNoteDraftCards } from '@/app/notes/actions';
import { type JournalEditorActions } from './journal-editor';
import { notifyKnowledgeChanged, useKnowledge } from './knowledge-context';
import type { KnowledgeNote } from '@/lib/knowledge-queries';
import type { ProblemCard } from '@/lib/queries';
import { NoteAutosave, noteDraftKey, type NoteDraft } from '@/lib/note-autosave';

interface NoteDocumentState {
  note: KnowledgeNote;
  tagText: string;
  knownTags: string[];
  tagPrefix: string;
  cards: Record<number, ProblemCard>;
  actions: JournalEditorActions;
  status: string;
  error: string;
  deleting: boolean;
  ready: boolean;
  recovery: NoteDraft | null;
  localError: string;
  restoreDraft: () => void;
  discardDraft: () => Promise<void>;
  flush: () => Promise<void>;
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
  const [cards, setCards] = useState<Record<number, ProblemCard>>(() => Object.fromEntries(initialCards.map((card) => [card.id, card])));
  const [savedAt, setSavedAt] = useState(note.updatedAt);
  const [status, setStatus] = useState('Checking browser drafts…');
  const [error, setError] = useState('');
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
    if (!recoveryRef.current) await saver.current?.flush();
  }, []);
  useEffect(() => {
    let active = true;
    let key: string;
    try { key = noteDraftKey(note.id, window.sessionStorage); }
    catch { key = `note:${note.id}:fallback`; }
    const controller = new NoteAutosave(key, note.id, saveNote, (state) => {
      if (!active) return;
      setStatus(({ idle: 'Autosaves', dirty: 'Unsaved changes…', saving: 'Saving…', saved: 'Saved ✓', error: 'Save failed' })[state.status]);
      setError(state.error ?? ''); setLocalError(state.localError ?? '');
    }, () => {
      if (active) setSavedAt(new Date().toISOString());
      notifyKnowledgeChanged();
    });
    saver.current = controller;
    void controller.readDraft().then((draft) => {
      if (!active) return;
      if (draft) { recoveryRef.current = draft; setRecovery(draft); setStatus('Unsaved browser draft found'); }
      else setStatus('Autosaves');
      readyRef.current = true; setReady(true);
    });
    const automatic = () => { if (!recoveryRef.current) void controller.flush(false); };
    const hide = () => { if (document.visibilityState === 'hidden') automatic(); };
    const warn = (event: BeforeUnloadEvent) => { if (controller.hasPending()) { event.preventDefault(); event.returnValue = ''; } };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('online', automatic);
    window.addEventListener('pagehide', automatic);
    window.addEventListener('beforeunload', warn);
    return () => {
      active = false; readyRef.current = false; controller.stop();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('online', automatic); window.removeEventListener('pagehide', automatic); window.removeEventListener('beforeunload', warn);
    };
  }, [note.id]);
  const restoreDraft = () => {
    const draft = recoveryRef.current;
    if (!draft || !saver.current) return;
    current.current = draft.note; setValue(draft.note); setTagText(draft.note.tags.join(', '));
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
    if (!readyRef.current || recoveryRef.current || deletingRef.current) return;
    current.current = { ...current.current, folder: folderValue, ...patch };
    setValue(current.current);
    saver.current?.change(current.current);
  };
  const actions: JournalEditorActions = {
    setTitle: (title) => change({ title }),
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
    if (!window.confirm('Delete this note? Links to it will become unresolved.')) return;
    setDeleting(true);
    deletingRef.current = true;
    try {
      await flush();
      const result = await deleteNote(note.id);
      if (result.ok) { await saver.current?.deleted().catch(() => {}); notifyKnowledgeChanged(); router.push('/notes'); router.refresh(); }
      else { setError(result.error ?? 'Could not delete'); setDeleting(false); deletingRef.current = false; }
    } catch { setError('Could not delete the note. Try again.'); setDeleting(false); deletingRef.current = false; }
  };
  return <NoteDocumentContext.Provider value={{ note: { ...value, folder: folderValue, updatedAt: savedAt }, tagText, knownTags, tagPrefix, cards, actions, status, error, deleting, ready, recovery, localError, restoreDraft, discardDraft, flush, remove,
    changeTitle: (title: string) => change({ title }),
    changeFolder: (folder: string) => { if (!readyRef.current || recoveryRef.current || deletingRef.current) return; setFolderDraft({ value: folder, base: note.folder }); change({ folder }); },
    changeTags: (text: string) => { if (!readyRef.current || recoveryRef.current || deletingRef.current) return; setTagText(text); change({ tags: text.split(',').map((tag) => tag.trim()).filter(Boolean) }); },
  }}>{children}</NoteDocumentContext.Provider>;
}

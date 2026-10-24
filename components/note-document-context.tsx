'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteNote, saveNote } from '@/app/notes/actions';
import { type JournalEditorActions } from './journal-editor';
import { notifyKnowledgeChanged, useKnowledge } from './knowledge-context';
import type { KnowledgeNote } from '@/lib/knowledge-queries';
import type { ProblemCard } from '@/lib/queries';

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
  const [status, setStatus] = useState('Autosaves');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [folderDraft, setFolderDraft] = useState<{ value: string; base: string } | null>(null);
  const folderValue = folderDraft && folderDraft.base === note.folder ? folderDraft.value : note.folder;
  const [tagText, setTagText] = useState(note.tags.join(', '));
  const knownTags = [...new Set(documents.flatMap((doc) => doc.tags))].sort();
  const tagPrefix = tagText.includes(',') ? tagText.slice(0, tagText.lastIndexOf(',') + 1) + ' ' : '';
  const current = useRef(note);
  const revision = useRef(0), saved = useRef(0), saving = useRef(false), mounted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { current.current = { ...current.current, folder: folderValue }; }, [folderValue]);
  const flush = useCallback(async () => {
    if (saving.current || saved.current === revision.current) return;
    saving.current = true;
    if (mounted.current) setStatus('Saving…');
    try {
      while (saved.current !== revision.current) {
        const version = revision.current;
        const result = await saveNote(current.current);
        if (!result.ok) throw new Error(result.error);
        saved.current = version;
      }
      if (mounted.current) { setStatus('Saved ✓'); setError(''); setSavedAt(new Date().toISOString()); }
      notifyKnowledgeChanged();
    } catch (failure) {
      if (mounted.current) { setStatus('Save failed'); setError(failure instanceof Error ? failure.message : 'Could not save'); }
    } finally { saving.current = false; }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const hide = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', hide);
    return () => { mounted.current = false; if (timer.current) clearTimeout(timer.current); document.removeEventListener('visibilitychange', hide); void flush(); };
  }, [flush]);
  const change = (patch: Partial<KnowledgeNote>) => {
    current.current = { ...current.current, folder: folderValue, ...patch };
    revision.current++;
    setValue(current.current); setStatus('Unsaved changes…');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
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
    if (timer.current) clearTimeout(timer.current);
    await flush();
    const result = await deleteNote(note.id);
    if (result.ok) { notifyKnowledgeChanged(); router.push('/notes'); router.refresh(); }
    else { setError(result.error ?? 'Could not delete'); setDeleting(false); }
  };
  return <NoteDocumentContext.Provider value={{ note: { ...value, folder: folderValue, updatedAt: savedAt }, tagText, knownTags, tagPrefix, cards, actions, status, error, deleting, flush, remove,
    changeTitle: (title: string) => change({ title }),
    changeFolder: (folder: string) => { setFolderDraft({ value: folder, base: note.folder }); change({ folder }); },
    changeTags: (text: string) => { setTagText(text); change({ tags: text.split(',').map((tag) => tag.trim()).filter(Boolean) }); },
  }}>{children}</NoteDocumentContext.Provider>;
}

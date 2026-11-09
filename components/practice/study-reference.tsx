'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { DockPaneSurface, useWorkspaceDock } from '../workspace/dock-context';
import type { StudyReferenceSnapshot } from './study-reference-reader';
import { STUDY_REFERENCE_EVENT, readStudyReference, type StudyReferenceTarget } from '@/lib/study-reference';
import { lockBodyScroll } from '@/lib/body-scroll-lock';

const StudyReferenceReader = dynamic(() => import('./study-reference-reader').then(module => module.StudyReferenceReader), {
  ssr: false, loading: () => <p role="status" className="p-5 text-sm text-muted">Loading notes…</p>,
});

/** Search previews are local to the mounted solving workspace; no route change. */
export function PracticeStudyReference({ problemId }: { problemId: number }) {
  const dock = useWorkspaceDock();
  const dialog = useRef<HTMLDialogElement>(null), previousFocus = useRef<HTMLElement | null>(null);
  const [preview, setPreview] = useState<StudyReferenceTarget | null>(null), [pinned, setPinned] = useState<(StudyReferenceSnapshot & { key: string }) | null>(null);
  const key = `practice-study-reference:${problemId}`;
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { const target = readStudyReference(JSON.parse(localStorage.getItem(key) ?? 'null')); if (target) setPinned({ key: target.id, target, scrollTop: 0 }); } catch { /* Optional device storage. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);
  useEffect(() => {
    const show = (event: Event) => {
      const target = readStudyReference((event as CustomEvent).detail);
      if (!target) return;
      event.preventDefault();
      // Global search closes its own dialog and restores editor focus first.
      setPreview(target);
    };
    window.addEventListener(STUDY_REFERENCE_EVENT, show);
    return () => window.removeEventListener(STUDY_REFERENCE_EVENT, show);
  }, []);
  useEffect(() => {
    if (!preview) return;
    const frame = requestAnimationFrame(() => {
      previousFocus.current = window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
      dialog.current?.showModal();
    });
    const unlock = lockBodyScroll();
    return () => { cancelAnimationFrame(frame); unlock(); };
  }, [preview]);
  const close = () => dialog.current?.close();
  const pin = (snapshot: StudyReferenceSnapshot) => {
    setPinned({ ...snapshot, key: crypto.randomUUID() });
    try { localStorage.setItem(key, JSON.stringify(snapshot.target)); } catch { /* Optional device storage. */ }
    dock.open('reference', matchMedia('(max-width: 1000px)').matches ? 'within' : 'right');
    close();
  };
  return <>
    <dialog ref={dialog} aria-labelledby="study-reference-title" data-testid="study-reference-dialog" onCancel={event => { event.preventDefault(); close(); }} onClose={() => { setPreview(null); if (previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true }); }} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
    }} className="fixed inset-0 m-auto h-[min(88dvh,1000px)] max-h-none w-[min(94vw,1120px)] max-w-none overflow-hidden rounded-xl border border-panel-border bg-panel p-0 text-slate-200 shadow-2xl outline-none backdrop:bg-black/65">
      {preview && <StudyReferenceReader key={`${preview.id}:${preview.href}:${preview.query}`} target={preview} onPin={pin} onClose={close} />}
    </dialog>
    <div hidden><DockPaneSurface id="reference">{pinned && dock.opened.has('reference') ? <StudyReferenceReader key={pinned.key} target={pinned.target} initialDocument={pinned.document} initialScroll={pinned.scrollTop} /> : <div className="p-5 text-sm text-muted">Search for study notes, then choose “Open in pane” to keep them beside your code.</div>}</DockPaneSurface></div>
  </>;
}

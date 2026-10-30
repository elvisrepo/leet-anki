'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { studyDestinations } from '@/app/study/actions';
import { studySource, type StudySource } from '@/lib/study-source';
const AddMaterial = dynamic(() => import('./add-material').then(module => module.AddMaterial), { ssr: false });

type Request = { id: string; source: StudySource; topics?: { id: string; title: string }[]; error?: string; saved?: string };
/** Receives an explicit native browser action; never navigates or saves on receipt. */
export function SendToStudy() {
  const router = useRouter(), pathname = usePathname();
  const [request, update] = useState<Request | null>(null), active = useRef<string | null>(null);
  async function load(id: string) {
    try {
      const result = await studyDestinations();
      if (active.current === id) update(value => value ? { ...value, ...(result.ok ? { topics: result.topics, error: undefined } : { error: result.error }) } : value);
    } catch { if (active.current === id) update(value => value ? { ...value, error: 'Could not load Study topics. Try again.' } : value); }
  }
  const close = () => { active.current = null; update(null); };
  useEffect(() => {
    const root = document.documentElement;
    const receive = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail || typeof detail.id !== 'string') return;
      let source: StudySource | null;
      try { source = studySource(detail.url, detail.title, detail.selection); }
      catch (error) { root.dataset.sendStudyError = error instanceof Error ? error.message : 'Invalid selection.'; return; }
      if (!source) { root.dataset.sendStudyError = 'Choose an HTTP(S) browser page.'; return; }
      if (active.current) { root.dataset.sendStudyError = 'Finish or close the current Send to Study form before sending another page.'; return; }
      active.current = detail.id; root.dataset.sendStudyReceipt = detail.id; delete root.dataset.sendStudyError;
      update({ id: detail.id, source }); void load(detail.id);
    };
    root.dataset.sendStudyReady = 'true'; document.addEventListener('leetanki:send-study', receive);
    return () => { delete root.dataset.sendStudyReady; document.removeEventListener('leetanki:send-study', receive); };
  }, []);
  if (!request) return null;
  if (request.topics && !request.saved) return <AddMaterial key={request.id} open onClose={close} topics={[]} collections={request.topics} initialSource={request.source} onAdded={id => {
    update(value => value ? { ...value, saved: id } : value);
    if (pathname === '/study' || pathname.startsWith('/study/')) router.refresh();
  }} />;
  return <SendStatus key={request.id + (request.saved ? ':saved' : '')} request={request} onClose={close} retry={() => { update({ ...request, error: undefined }); void load(request.id); }} />;
}

function SendStatus({ request, onClose, retry }: { request: Request; onClose: () => void; retry: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close(); }, []);
  return <dialog ref={dialog} aria-labelledby="send-study-status" onCancel={onClose} className="m-auto w-[min(94vw,440px)] rounded-xl border border-panel-border bg-panel p-5 text-slate-200 backdrop:bg-black/65">
    <h2 id="send-study-status" className="text-lg font-semibold">{request.saved ? 'Added to Study' : 'Send to Study'}</h2>
    <p role="status" className="mt-3 text-sm text-muted">{request.saved ? 'Your material is saved. Your current workspace is still open.' : request.error || 'Loading your Study topics…'}</p>
    <div className="mt-5 flex gap-2">{request.saved && <Link href={`/study/${request.saved}`} onClick={onClose} className="rounded-lg bg-accent px-3 py-2 text-sm text-white">Open material →</Link>}{request.error && <button onClick={retry} className="rounded-lg bg-accent px-3 py-2 text-sm text-white">Retry</button>}<button onClick={onClose} className="rounded-lg border border-panel-border px-3 py-2 text-sm">{request.saved ? 'Done' : 'Cancel'}</button></div>
  </dialog>;
}

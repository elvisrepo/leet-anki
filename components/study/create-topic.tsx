'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { addStudyTopic, updateStudyTopic } from '@/app/study/actions';
import type { StudyResource } from '@/lib/study';

export function CreateStudyTopic({ onClose, topic }: { onClose: () => void; topic?: StudyResource }) {
  const router = useRouter(), dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(topic?.title ?? ''), [description, setDescription] = useState(topic?.description ?? ''), [error, setError] = useState('');
  const [pending, run] = useTransition();
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; dialog.current?.showModal(); return () => previous?.focus(); }, []);
  return <dialog ref={dialog} aria-labelledby="new-study-topic" onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }} className="m-auto w-[min(94vw,520px)] rounded-xl border border-panel-border bg-panel p-5 text-slate-200 backdrop:bg-black/65">
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); run(async () => { const result = topic ? await updateStudyTopic(topic.id, title, description) : await addStudyTopic({ title, description }); if (!result.ok) { setError(result.error); return; } if (!topic) router.push(`/study/${result.id}`); router.refresh(); onClose(); }); }}>
      <header className="flex items-center justify-between"><h2 id="new-study-topic" className="text-lg font-semibold">{topic ? 'Edit study topic' : 'New study topic'}</h2><button type="button" aria-label="Close topic settings" disabled={pending} onClick={onClose}>×</button></header>
      <p className="text-xs leading-relaxed text-muted">Bring books, videos, documents, and your own notes together around one subject.</p>
      <label className="block space-y-2 text-xs text-muted">Topic title<input autoFocus required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Distributed systems" className="w-full rounded-lg border border-panel-border bg-transparent p-2.5 text-sm text-white" /></label>
      <label className="block space-y-2 text-xs text-muted">Description (optional)<textarea maxLength={4000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What do you want to understand or build?" className="w-full rounded-lg border border-panel-border bg-transparent p-2.5 text-sm text-white" /></label>
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      <button disabled={pending} className="w-full rounded-lg bg-accent py-2.5 text-sm font-medium text-white disabled:opacity-50">{pending ? 'Saving…' : topic ? 'Save topic' : 'Create topic'}</button>
    </form>
  </dialog>;
}

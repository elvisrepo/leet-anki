'use client';
import { useEffect, useRef, useState } from 'react';
import { get, set } from 'idb-keyval';
import { useRouter } from 'next/navigation';
import { capture } from '@/app/capture/actions';
import { IMAGE_MIME_TYPES, MAX_IMAGE_BYTES } from '@/lib/journal';
import { appendCaptureSelection } from '@/lib/capture-selection.mjs';

type Draft = { id: string; title: string; text: string; topicId: string; image?: File };
const KEY = 'leetanki:quick-capture:v1';
const fresh = (topicId = ''): Draft => ({ id: crypto.randomUUID(), title: '', text: '', topicId });
export function QuickCapture({ topics }: { topics: { id: string; title: string }[] }) {
  const router = useRouter();
  const [draft, update] = useState<Draft | null>(null), [error, setError] = useState(''), [localError, setLocalError] = useState('');
  const [pending, setPending] = useState(false), [saved, setSaved] = useState('');
  const [selectionNotice, setSelectionNotice] = useState('');
  const queue = useRef(Promise.resolve()), form = useRef<HTMLFormElement>(null), text = useRef<HTMLTextAreaElement>(null), preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.captureReady = draft && !pending ? 'true' : 'false';
    const receive = (event: Event) => {
      if (!draft || pending) return;
      const detail = (event as CustomEvent).detail;
      if (!detail || typeof detail.id !== 'string') return;
      try {
        const next = appendCaptureSelection(draft, detail.selection);
        root.dataset.captureReady = 'false'; root.dataset.captureReceipt = detail.id; delete root.dataset.captureError;
        update(next); setError(''); setSelectionNotice('Selected text and source added to this draft.');
      } catch (error) { const message = error instanceof Error ? error.message : 'Could not add selected text.'; root.dataset.captureError = message; setError(message); }
    };
    document.addEventListener('leetanki:capture-selection', receive);
    return () => { root.dataset.captureReady = 'false'; document.removeEventListener('leetanki:capture-selection', receive); };
  }, [draft, pending]);
  useEffect(() => {
    const focus = () => { router.refresh(); if (document.activeElement === document.body) text.current?.focus(); };
    window.addEventListener('focus', focus); return () => window.removeEventListener('focus', focus);
  }, [router]);
  useEffect(() => {
    let alive = true;
    void get<Draft>(KEY).then(value => {
      if (alive) { update(value && typeof value.id === 'string' && typeof value.text === 'string' && typeof value.title === 'string' && typeof value.topicId === 'string' ? value : fresh()); setTimeout(() => text.current?.focus(), 0); }
    }).catch(() => { if (alive) { update(fresh()); setLocalError('Local drafts are unavailable. Keep this window open until you save.'); } });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!draft) return;
    queue.current = queue.current.then(() => set(KEY, draft)).catch(() => { setLocalError('Could not keep a local draft. Keep this window open until you save.'); });
  }, [draft]);
  useEffect(() => {
    if (!draft?.image || !preview.current) return;
    const url = URL.createObjectURL(draft.image); preview.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [draft?.image]);
  function image(file: File) {
    if (!IMAGE_MIME_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES || !file.size) { setError('Choose a PNG, JPEG, WebP, GIF, or AVIF image under 5 MB.'); return; }
    update(value => value ? { ...value, image: file } : value); setError('');
  }
  async function save() {
    if (!draft || pending) return;
    setPending(true); setError('');
    const data = new FormData();
    for (const field of ['id', 'title', 'text', 'topicId'] as const) data.set(field, draft[field]);
    if (draft.image) data.set('image', draft.image);
    try {
      const result = await capture(data);
      if (!result.ok) { setError(result.error); return; }
      setSaved(result.href); setSelectionNotice(''); update(fresh(draft.topicId)); text.current?.focus();
    } catch { setError('Save was interrupted. Your draft is kept; retry to check or save this capture.'); }
    finally { setPending(false); }
  }
  return <section className="mx-auto max-w-xl" aria-labelledby="quick-capture-title">
    <header className="mb-5"><h1 id="quick-capture-title" className="text-xl font-semibold text-white">Quick capture</h1><p className="mt-1 text-sm text-muted">An idea, a link, a screenshot. Organize it later.</p></header>
    {saved && <p role="status" className="mb-4 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-300">Saved. <a href={saved} target="_blank" rel="noopener" className="underline underline-offset-2">Open saved capture →</a></p>}
    {selectionNotice && <p role="status" className="mb-3 text-xs text-accent">{selectionNotice}</p>}
    <form ref={form} onSubmit={event => { event.preventDefault(); void save(); }} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); form.current?.requestSubmit(); } }} onPaste={event => {
      if (pending || !draft) return;
      const file = [...event.clipboardData.items].find(item => item.type.startsWith('image/'))?.getAsFile();
      if (file) { event.preventDefault(); image(file); }
    }} className="space-y-4">
      <fieldset disabled={!draft || pending} className="space-y-4 disabled:opacity-60">
        <label className="block text-xs text-muted">Save to<select value={draft?.topicId ?? ''} onChange={event => update(value => value ? { ...value, topicId: event.target.value } : value)} className="mt-1.5 block w-full rounded-lg border border-panel-border bg-panel px-3 py-2.5 text-sm text-white"><option value="">Notes · Inbox</option>{draft?.topicId && !topics.some(topic => topic.id === draft.topicId) && <option value={draft.topicId}>Unavailable topic — choose another</option>}{topics.map(topic => <option key={topic.id} value={topic.id}>Study · {topic.title}</option>)}</select></label>
        <label className="block text-xs text-muted">Title <span>(optional)</span><input maxLength={200} value={draft?.title ?? ''} onChange={event => update(value => value ? { ...value, title: event.target.value } : value)} placeholder="Name this idea…" className="mt-1.5 block w-full rounded-lg border border-panel-border bg-panel px-3 py-2.5 text-sm text-white outline-none focus:border-accent" /></label>
        <label className="block text-xs text-muted">Text or link<textarea ref={text} autoFocus maxLength={100000} value={draft?.text ?? ''} onChange={event => update(value => value ? { ...value, text: event.target.value } : value)} placeholder="What do you want to remember? Paste a screenshot here too." className="mt-1.5 block min-h-40 w-full resize-y rounded-lg border border-panel-border bg-panel px-3 py-3 text-sm leading-relaxed text-white outline-none focus:border-accent" /></label>
        {draft?.image && <div className="rounded-lg border border-panel-border p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={preview} alt="Screenshot to capture" className="max-h-40 max-w-full rounded object-contain" />
          <button type="button" onClick={() => update(value => value ? { ...value, image: undefined } : value)} className="mt-2 text-xs text-muted hover:text-white">Remove image</button>
        </div>}
        <label className="inline-flex cursor-pointer items-center rounded-lg border border-panel-border px-3 py-2 text-xs hover:border-accent focus-within:outline-2 focus-within:outline-accent">{draft?.image ? 'Replace image' : '+ Add image'}<input aria-label="Add capture image" type="file" accept={IMAGE_MIME_TYPES.join(',')} className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) image(file); event.target.value = ''; }} /></label>
      </fieldset>
      {localError && <p role="alert" className="text-xs text-amber-300">{localError}</p>}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {error.startsWith('This capture') && <button type="button" disabled={pending} onClick={() => { update(value => value ? { ...value, id: crypto.randomUUID() } : value); setError(''); }} className="text-sm text-accent underline">Keep this draft as a new capture</button>}
      <footer className="flex items-center justify-between gap-4 border-t border-panel-border pt-4"><span className="text-[11px] text-muted">Draft stays on this device · Ctrl/⌘ + Enter to save</span><button type="submit" disabled={!draft || pending || (!draft.text.trim() && !draft.image)} className="shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40">{pending ? 'Saving…' : 'Save capture'}</button></footer>
    </form>
  </section>;
}

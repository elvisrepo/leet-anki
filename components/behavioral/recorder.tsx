'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import fixWebmDuration from 'fix-webm-duration';
import { MicrophoneTest } from '../microphone-test';
import { MicrophoneTestSession } from '@/lib/microphone-test';
import { prepareBehavioralStory } from '@/app/behavioral/actions';
import { MAX_BEHAVIORAL_SECONDS, type BehavioralLevel, type StorySnapshot } from '@/lib/behavioral/catalog';

export function BehavioralRecorder({ questionId, storyId, level, company, beforeStart, onBusy, onStarted }: {
  questionId: string; storyId: string | null; level: BehavioralLevel; company: string;
  beforeStart: () => Promise<boolean>; onBusy: (busy: boolean) => void; onStarted: () => void;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'recording' | 'processing' | 'ready' | 'saving'>('idle');
  const [error, setError] = useState(''), [elapsed, setElapsed] = useState(0), [peak, setPeak] = useState(-100), [url, setUrl] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false), [deviceId, setDeviceId] = useState(''), [gain, setGain] = useState(0);
  // Headphone-friendly defaults; the user can enable browser speech processing.
  const [echo, setEcho] = useState(false), [processing, setProcessing] = useState(false), [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const session = useRef<MicrophoneTestSession | null>(null), generation = useRef(0), preview = useRef('');
  const clip = useRef<{ id: string; blob: Blob; durationSeconds: number; storySnapshot: StorySnapshot | null; targetLevel: BehavioralLevel; company: string } | null>(null);
  useEffect(() => () => { generation.current++; session.current?.dispose(); if (preview.current) URL.revokeObjectURL(preview.current); }, []);
  const busy = phase !== 'idle';
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const navigate = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.download || link.target === '_blank' || link.href.startsWith('blob:') || link.href === window.location.href) return;
      if (!window.confirm('Leave and discard this unsaved recording?')) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('beforeunload', warn); document.addEventListener('click', navigate, true);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', navigate, true); };
  }, [busy]);
  const discard = () => {
    generation.current++; session.current?.dispose(); session.current = null;
    clip.current = null; if (preview.current) URL.revokeObjectURL(preview.current);
    preview.current = ''; setUrl(''); setElapsed(0); setPeak(-100); setPhase('idle'); onBusy(false); setError('');
  };
  const start = async () => {
    const token = ++generation.current;
    setError(''); setSettingsOpen(false); setPhase('preparing'); onBusy(true);
    try {
      if (!await beforeStart()) throw new Error('Save or recover your story draft before recording.');
      const prepared = await prepareBehavioralStory(storyId);
      if (generation.current !== token) return;
      if (!prepared.ok) throw new Error(prepared.error);
      const snapshot = prepared.snapshot;
      const next = new MicrophoneTestSession({
        deviceId, gainDb: gain, echoCancellation: echo, browserProcessing: processing, maxSeconds: MAX_BEHAVIORAL_SECONDS,
        onLevel: (value, seconds) => { setPhase('recording'); setElapsed(seconds); setPeak(value.peakDb); },
        onComplete: (blob, durationMs) => {
          setPhase('processing');
          void (async () => {
            let recorded = blob;
            if (blob.type.startsWith('audio/webm')) try { recorded = await fixWebmDuration(blob, durationMs, { logger: false }); } catch { /* Keep encoded bytes. */ }
            if (generation.current !== token) return;
            if (!recorded.size) { setError('No audio captured. Try again.'); setPhase('idle'); onBusy(false); return; }
            clip.current = { id: crypto.randomUUID(), blob: recorded, durationSeconds: Math.min(MAX_BEHAVIORAL_SECONDS, Math.max(1, Math.round(durationMs / 1000))), storySnapshot: snapshot, targetLevel: level, company };
            preview.current = URL.createObjectURL(recorded); setUrl(preview.current); setPhase('ready');
          })();
        },
        onError: (err) => { setError(err instanceof Error ? err.message : 'Could not record this microphone.'); setPhase('idle'); onBusy(false); },
      });
      session.current = next; onStarted(); await next.start();
    } catch (err) {
      if (generation.current !== token) return;
      setError(err instanceof Error ? err.message : 'Could not prepare recording.'); setPhase('idle'); onBusy(false);
    }
  };
  const save = async () => {
    const item = clip.current; if (!item) return;
    setPhase('saving'); setError('');
    try {
      const { blob, ...metadata } = item; const data = new FormData(); data.set('metadata', JSON.stringify({ ...metadata, questionId })); data.set('audio', blob, 'answer.webm');
      const response = await fetch('/api/behavioral/attempts', { method: 'POST', body: data });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Could not save recording.');
      onBusy(false); setPhase('idle'); clip.current = null; router.push(`/behavioral/attempts/${result.id}`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Upload failed. Your recording is retained; try saving again.'); setPhase('ready'); }
  };
  const refreshDevices = async (requestAccess = false) => {
    try {
      if (requestAccess) { const input = await navigator.mediaDevices.getUserMedia({ audio: true }); input.getTracks().forEach((track) => track.stop()); }
      setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'));
    } catch { setError('Allow microphone access in your browser’s site settings to choose an input.'); }
  };
  return <section aria-label="Practice recording" className="space-y-5 rounded-xl border border-accent/25 bg-accent/5 p-5 md:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-wider text-accent">Speak it, don’t read it</p><h2 className="mt-2 text-xl font-semibold text-white">Practice your answer</h2></div><span className={`rounded-full px-3 py-1.5 text-xs ${phase === 'recording' ? 'bg-rose-400/10 text-rose-300' : 'bg-white/5 text-muted'}`}>{phase === 'idle' ? 'Ready when you are' : phase === 'recording' ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')} · Recording` : phase === 'ready' ? 'Recorded · not saved yet' : phase === 'preparing' ? 'Preparing microphone…' : phase === 'saving' ? 'Saving attempt…' : 'Preparing playback…'}</span></div>
    <p className="max-w-xl text-sm leading-relaxed text-muted">Answer naturally. Explain your own actions, results, and learning. Notes hide when you begin. Audio stops after 10 minutes; save the attempt when you are ready.</p>
    {phase === 'recording' && <div role="meter" aria-label="Voice peak level" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.min(0, Math.max(-60, peak))} className="h-2 overflow-hidden rounded bg-black/30"><div className={`h-full ${peak >= -1 ? 'bg-rose-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, Math.max(0, (peak + 60) / 60 * 100))}%` }} /></div>}
    {url && <audio aria-label="Unsaved behavioral answer" controls src={url} className="w-full" />}
    <div className="flex flex-wrap gap-2">{phase === 'idle' && <><button onClick={() => void start()} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white">● Record answer</button><button onClick={() => { setSettingsOpen(!settingsOpen); if (!settingsOpen) void refreshDevices(); }} className="rounded-lg border border-panel-border px-4 py-2.5 text-sm text-muted">Mic & test</button></>}{(phase === 'recording' || phase === 'preparing') && <button onClick={() => { if (session.current?.stop()) setPhase('processing'); else discard(); }} className="rounded-lg border border-rose-400/30 px-4 py-2.5 text-sm text-rose-300">Stop recording</button>}{phase === 'ready' && <><button onClick={() => void save()} className="rounded-lg bg-accent px-4 py-2.5 text-sm text-white">Save & review attempt</button><a href={url} download="behavioral-answer.webm" className="rounded-lg border border-panel-border px-4 py-2.5 text-sm text-muted">Download</a><button onClick={discard} className="rounded-lg border border-panel-border px-4 py-2.5 text-sm text-muted">Discard & retry</button></>}</div>
    {settingsOpen && phase === 'idle' && <div className="max-w-md space-y-3 rounded-lg border border-panel-border bg-panel p-4"><label className="block space-y-1 text-xs text-muted">Microphone<select value={deviceId} onChange={(e) => setDeviceId(e.target.value)} className="w-full rounded border border-panel-border bg-background p-2"><option value="">System default microphone</option>{devices.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}</select></label><button onClick={() => void refreshDevices(true)} className="text-xs text-accent">Allow microphone access / refresh inputs</button><MicrophoneTest key={deviceId} deviceId={deviceId} gainDb={gain} onGainChange={setGain} echoCancellation={echo} onEchoCancellationChange={setEcho} browserProcessing={processing} onBrowserProcessingChange={setProcessing} /></div>}
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}<p className="text-[11px] text-muted">Recording stays in this browser until you save. Nothing is sent to an AI provider.</p>
  </section>;
}

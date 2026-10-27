'use client';

import { useEffect, useRef, useState } from 'react';
import fixWebmDuration from 'fix-webm-duration';
import { MicrophoneTestSession, MIC_TEST_SECONDS } from '@/lib/microphone-test';

type TestClip = { url: string; requestedEcho: boolean; browserProcessing: boolean; actualSettings: MediaTrackSettings };
const clipKey = (echo: boolean, processing: boolean) => `${echo}-${processing}`;
const reported = (value: unknown) => typeof value === 'boolean' ? value ? 'on' : 'off' : 'unavailable';

export function MicrophoneTest({ deviceId, gainDb, onGainChange, echoCancellation, onEchoCancellationChange, browserProcessing, onBrowserProcessingChange }: {
  deviceId: string; gainDb: number; onGainChange: (db: number) => void;
  echoCancellation: boolean; onEchoCancellationChange: (enabled: boolean) => void;
  browserProcessing: boolean; onBrowserProcessingChange: (enabled: boolean) => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'testing' | 'processing' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState({ peakDb: -100, rmsDb: -100, clipping: false });
  const [clips, setClips] = useState<TestClip[]>([]);
  const session = useRef<MicrophoneTestSession | null>(null);
  const clipUntil = useRef(0);
  const previews = useRef(new Map<string, string>());
  const panel = useRef<HTMLElement>(null);

  useEffect(() => () => {
    session.current?.dispose();
    session.current = null;
    for (const url of previews.current.values()) URL.revokeObjectURL(url);
    previews.current.clear();
  }, []);

  const start = () => {
    session.current?.dispose();
    panel.current?.querySelectorAll('audio').forEach((audio) => audio.pause());
    setError(''); setElapsed(0);
    setLevel({ peakDb: -100, rmsDb: -100, clipping: false }); clipUntil.current = 0;
    setPhase('testing');
    let actualSettings: MediaTrackSettings = {};
    const key = clipKey(echoCancellation, browserProcessing);
    const next = new MicrophoneTestSession({
      deviceId, gainDb, echoCancellation, browserProcessing,
      onCaptureSettings: (settings) => { actualSettings = settings; },
      onLevel: (nextLevel, seconds) => {
        if (nextLevel.clipping) clipUntil.current = performance.now() + 1000;
        setLevel({ ...nextLevel, clipping: performance.now() < clipUntil.current });
        setElapsed(seconds);
      },
      onComplete: (blob, duration) => {
        if (session.current !== next) return;
        setPhase('processing');
        void (async () => {
          let result = blob;
          if (blob.type.startsWith('audio/webm')) {
            try { result = await fixWebmDuration(blob, duration, { logger: false }); } catch { /* Keep original playable bytes. */ }
          }
          if (session.current !== next) return;
          if (!result.size) { setError('No audio was captured. Try again.'); setPhase('error'); return; }
          const previous = previews.current.get(key);
          if (previous) URL.revokeObjectURL(previous);
          const url = URL.createObjectURL(result);
          previews.current.set(key, url);
          setClips((current) => [...current.filter((clip) => clipKey(clip.requestedEcho, clip.browserProcessing) !== key), { url, requestedEcho: echoCancellation, browserProcessing, actualSettings }]);
          setPhase('ready');
        })();
      },
      onError: (err) => {
        setError(err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Allow microphone access in your browser’s site settings, then try again.'
          : err instanceof Error ? err.message : 'Could not test this microphone. Choose another input.');
        setPhase('error');
      },
    });
    session.current = next;
    void next.start();
  };

  const active = phase === 'testing';
  const percent = Math.max(0, Math.min(100, (level.peakDb + 60) / 60 * 100));
  return (
    <section ref={panel} aria-label="Microphone test" className="space-y-3 border-t border-panel-border pt-3">
      <div className="flex items-center justify-between"><span className="font-medium text-white">Test your microphone</span><span className="text-[11px] text-muted">Up to {MIC_TEST_SECONDS}s</span></div>
      <label className="flex items-center justify-between gap-3 text-xs text-muted">
        Echo cancellation
        <input aria-label="Echo cancellation" type="checkbox" role="switch" checked={echoCancellation} disabled={active || phase === 'processing'} onChange={(event) => onEchoCancellationChange(event.target.checked)} className="accent-violet-400" />
      </label>
      <label className="flex items-center justify-between gap-3 text-xs text-muted">
        Browser noise reduction + auto gain
        <input aria-label="Browser noise reduction and automatic gain" type="checkbox" role="switch" checked={browserProcessing} disabled={active || phase === 'processing'} onChange={(event) => onBrowserProcessingChange(event.target.checked)} className="accent-violet-400" />
      </label>
      <p className="text-[11px] leading-relaxed text-muted">Wear headphones. To check the remaining echo, leave echo cancellation off and compare the same sentence with browser noise reduction + auto gain on, then off. Keep gain and mic position the same. Keyboard filters stay on.</p>
      <label className="block space-y-1 text-xs text-muted">
        <span className="flex justify-between"><span>Microphone gain</span><span>{gainDb > 0 ? '+' : ''}{gainDb} dB</span></span>
        <input aria-label="Microphone gain" type="range" min="-12" max="12" step="1" value={gainDb} className="w-full accent-violet-400" onChange={(event) => {
          const db = Number(event.target.value); onGainChange(db); session.current?.setGain(db);
        }} />
      </label>
      <div role="meter" aria-label="Microphone peak level" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.max(-60, Math.min(0, level.peakDb))} aria-valuetext={active ? `${Math.round(level.peakDb)} dBFS` : 'Microphone stopped'} className="h-2 overflow-hidden rounded bg-black/40">
        <div className={`h-full transition-[width] duration-100 ${level.clipping ? 'bg-rose-400' : level.peakDb > -6 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: active ? `${percent}%` : '0%' }} />
      </div>
      <div className="flex justify-between text-[10px] text-muted"><span>−60 dBFS</span><span>0 dBFS · clipping</span></div>
      <p role="status" className={`text-[11px] ${level.clipping && active ? 'text-rose-300' : 'text-muted'}`}>
        {active ? `${elapsed}s · ${level.clipping ? 'Too loud — lower gain' : level.peakDb < -36 ? 'Quiet — speak or raise gain' : level.peakDb > -6 ? 'Loud — lower gain slightly' : 'Good level'}` : 'Speak normally and type a little, then listen back.'}
      </p>
      <button type="button" disabled={phase === 'processing'} onClick={active ? () => {
        if (session.current?.stop()) setPhase('processing');
        else { session.current?.dispose(); session.current = null; setPhase('idle'); }
      } : start} className="rounded border border-accent/40 px-2 py-1 text-xs text-accent">
        {active ? 'Stop test' : phase === 'processing' ? 'Preparing playback…' : clips.some((clip) => clip.requestedEcho === echoCancellation && clip.browserProcessing === browserProcessing) ? 'Test again' : 'Start mic test'}
      </button>
      {clips.map((clip) => (
        <div key={clipKey(clip.requestedEcho, clip.browserProcessing)} className="space-y-1 rounded border border-panel-border p-2">
          <p className="text-xs text-white">Echo {clip.requestedEcho ? 'on' : 'off'} · Browser processing {clip.browserProcessing ? 'on' : 'off'}</p>
          <p className="text-[11px] text-muted">Browser reports: echo {reported(clip.actualSettings.echoCancellation)}, noise reduction {reported(clip.actualSettings.noiseSuppression)}, auto gain {reported(clip.actualSettings.autoGainControl)}.</p>
          {(['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const).some((name) => typeof clip.actualSettings[name] === 'boolean' && clip.actualSettings[name] !== (name === 'echoCancellation' ? clip.requestedEcho : clip.browserProcessing)) && <p className="text-[11px] text-amber-200">A requested setting was not applied.</p>}
          <audio aria-label={`Microphone test playback, echo cancellation ${clip.requestedEcho ? 'on' : 'off'}, browser processing ${clip.browserProcessing ? 'on' : 'off'}`} controls={!active && phase !== 'processing'} src={clip.url} className="h-9 w-full" onPlay={(event) => {
            if (active || phase === 'processing') { event.currentTarget.pause(); return; }
            panel.current?.querySelectorAll('audio').forEach((audio) => { if (audio !== event.currentTarget) audio.pause(); });
          }} />
        </div>
      ))}
      {error && <p role="alert" className="text-[11px] text-amber-200">{error}</p>}
      <p className="text-[11px] leading-relaxed text-muted">Aim for speech peaks around −18 to −6 dBFS. Gain and both processing settings apply to new solve recordings in this workspace. Changes after a test need a new test to hear them. Test audio stays in this browser and is cleared when you close Mic.</p>
    </section>
  );
}

'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { MAX_TEXT_CHARS } from '@/lib/journal';
import { microphoneCaptureOptions } from '@/lib/recording-capture';
import { Button } from './ui';

type DictationResult = { ok: true; text: string } | { ok: false; error: string };
declare global {
  interface Window {
    journalDictation?: {
      transcribe(id: string, wav: ArrayBuffer): Promise<DictationResult>;
      cancel(id: string): void;
    };
  }
}

type Phase = 'idle' | 'starting' | 'recording' | 'transcribing' | 'review';
type Recording = {
  id: string;
  stream?: MediaStream;
  recorder?: MediaRecorder;
  timeout?: number;
  sent?: boolean;
};

const durationSeconds = 120;
const sampleRate = 16000;
const subscribe = () => () => {};
const hasDesktopBridge = () => Boolean(window.journalDictation);
const serverSnapshot = () => false;

async function recordingToWav(recording: Blob) {
  const decoder = new OfflineAudioContext(1, 1, sampleRate);
  const decoded = await decoder.decodeAudioData(await recording.arrayBuffer());
  const samples = Math.min(decoded.length, sampleRate * durationSeconds);
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index));
  const wav = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(wav);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, wav.byteLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, samples * 2, true);
  for (let index = 0; index < samples; index++) {
    let mono = 0;
    for (const channel of channels) mono += channel[index];
    const value = Math.max(-1, Math.min(1, mono / channels.length));
    view.setInt16(44 + index * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return wav;
}

function releaseMicrophone(recording: Recording) {
  window.clearTimeout(recording.timeout);
  recording.stream?.getTracks().forEach((track) => track.stop());
}

function discardRecording(recording: Recording | null) {
  if (!recording) return;
  if (recording.recorder && recording.recorder.state !== 'inactive') recording.recorder.stop();
  releaseMicrophone(recording);
  if (recording.sent) window.journalDictation?.cancel(recording.id);
}

export function JournalDictation({ onInsert }: { onInsert: (text: string) => string | null }) {
  const available = useSyncExternalStore(subscribe, hasDesktopBridge, serverSnapshot);
  const [phase, setPhase] = useState<Phase>('idle');
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const [inserted, setInserted] = useState(false);
  const active = useRef<Recording | null>(null);
  const mic = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const transcriptId = useId();

  useEffect(() => () => {
    const recording = active.current;
    active.current = null;
    discardRecording(recording);
  }, []);
  useEffect(() => { if (phase === 'review') preview.current?.focus(); }, [phase]);

  function reset() {
    const recording = active.current;
    active.current = null;
    discardRecording(recording);
    setPhase('idle');
    setTranscript('');
    setError('');
    setInserted(false);
    requestAnimationFrame(() => mic.current?.focus());
  }

  function stop(recording: Recording) {
    if (active.current !== recording || recording.recorder?.state !== 'recording') return;
    recording.recorder.stop();
    releaseMicrophone(recording);
    setPhase('transcribing');
  }

  async function start() {
    const bridge = window.journalDictation;
    if (!bridge || active.current) return;
    const recording: Recording = { id: crypto.randomUUID() };
    active.current = recording;
    setError('');
    setInserted(false);
    setPhase('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia(microphoneCaptureOptions());
      recording.stream = stream;
      if (active.current !== recording) { releaseMicrophone(recording); return; }
      const recorder = new MediaRecorder(stream);
      recording.recorder = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => {
        if (active.current !== recording) return;
        reset();
        setError('The microphone stopped recording. Try again.');
      };
      recorder.onstop = async () => {
        releaseMicrophone(recording);
        if (active.current !== recording) return;
        setPhase('transcribing');
        try {
          if (!chunks.length) throw new Error('No audio was recorded. Try again.');
          const wav = await recordingToWav(new Blob(chunks, { type: recorder.mimeType }));
          if (active.current !== recording) return;
          recording.sent = true;
          const result = await bridge.transcribe(recording.id, wav);
          if (active.current !== recording) return;
          if (!result.ok) throw new Error(result.error);
          if (!result.text.trim()) throw new Error('Handy found no speech. Try recording again.');
          active.current = null;
          setTranscript(result.text);
          setPhase('review');
        } catch (failure) {
          if (active.current !== recording) return;
          active.current = null;
          setPhase('idle');
          requestAnimationFrame(() => mic.current?.focus());
          setError(failure instanceof Error && failure.name === 'Error' ? failure.message : 'The recording could not be read. Try again.');
        }
      };
      recorder.start();
      recording.timeout = window.setTimeout(() => stop(recording), durationSeconds * 1000);
      setPhase('recording');
    } catch (failure) {
      if (active.current !== recording) return;
      reset();
      const name = failure instanceof Error ? failure.name : '';
      setError(name === 'NotAllowedError' ? 'Allow microphone access to start dictation.'
        : name === 'NotFoundError' ? 'No microphone was found. Connect one and try again.'
        : 'The microphone could not start. Check your input and try again.');
    }
  }

  if (!available) return null;
  const recording = phase === 'recording';
  return (
    <section aria-label="Journal dictation" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={mic} type="button" size="sm" variant={recording ? 'danger' : 'secondary'}
          disabled={phase !== 'idle' && !recording}
          onClick={() => { if (recording && active.current) stop(active.current); else void start(); }}>
          {recording ? <span aria-hidden="true" className="size-2 rounded-sm bg-current" />
            : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className="size-4">
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10v1a7 7 0 0 0 14 0v-1m-7 8v4m-3 0h6" />
            </svg>}
          {recording ? 'Stop recording' : 'Dictate'}
        </Button>
        {phase !== 'idle' && phase !== 'review' &&
          <Button type="button" size="sm" variant="ghost" onClick={reset}>Cancel</Button>}
        <span role="status" className="text-xs text-muted">
          {phase === 'starting' && 'Waiting for microphone access…'}
          {recording && 'Recording · up to 2 minutes'}
          {phase === 'transcribing' && 'Transcribing locally with Handy…'}
          {inserted && 'Transcript added to the end of this entry.'}
        </span>
      </div>
      {phase === 'review' && <div className="space-y-2 rounded-lg border border-panel-border bg-panel p-3">
        <label htmlFor={transcriptId} className="text-sm font-medium text-slate-200">Review transcript</label>
        <textarea id={transcriptId} ref={preview} rows={4} maxLength={MAX_TEXT_CHARS} value={transcript}
          onChange={(event) => setTranscript(event.target.value)}
          className="block w-full rounded-lg border border-panel-border bg-background px-3 py-2 text-sm text-slate-200 focus:border-accent focus:outline-none" />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={!transcript.trim()} onClick={() => {
            const failure = onInsert(transcript.trim());
            if (failure) setError(failure);
            else { reset(); setInserted(true); }
          }}>Insert into entry</Button>
          <Button type="button" size="sm" variant="ghost" onClick={reset}>Discard</Button>
        </div>
      </div>}
      {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
    </section>
  );
}

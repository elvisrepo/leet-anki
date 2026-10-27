'use client';

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react';
import { MicrophoneTest } from '@/components/microphone-test';
import { prepareRecordingAudio } from '@/lib/recording-audio';
import { RecordingClock } from '@/lib/recording-clock';
import { finalizeRecordingWebm } from '@/lib/recording-webm';
import { cn } from '@/lib/cn';
import { MAX_RECORDING_SECONDS, MAX_VIDEO_BYTES } from '@/lib/recording';
import { createScreenRecorder, microphoneCaptureOptions, SCREEN_CAPTURE_OPTIONS, RECORDING_SIZE_STOP_BYTES } from '@/lib/recording-capture';
import { formatTimerClock } from '@/lib/solve-timer';

type Phase = 'idle' | 'requesting' | 'recording' | 'paused' | 'processing' | 'ready' | 'error';

export interface VideoRecordingSelection {
  id: number | null;
  error?: string;
}

export interface VideoRecorderHandle {
  /** Stop an in-progress recording, upload it if needed, and return the draft id for logAttempt. */
  getRecordingId: () => Promise<VideoRecordingSelection>;
  /** Clear local state after a successful log; the server recording is now attached. */
  clearAfterLog: () => void;
  /** Stop recording and delete an uploaded-but-unattached recording. */
  clearDraft: () => void;
}

interface DisplayEndedListener {
  track: MediaStreamTrack;
  handler: () => void;
}

function captureError(error: unknown, source: 'screen' | 'microphone'): string {
  if (error instanceof DOMException) {
    if (
      error.name === 'NotAllowedError' ||
      error.name === 'SecurityError' ||
      error.name === 'AbortError'
    ) {
      return source === 'screen' ? 'Screen sharing cancelled' : 'Microphone permission denied';
    }
    if (error.name === 'NotFoundError') {
      return source === 'screen' ? 'No screen available' : 'No microphone found';
    }
    if (error.name === 'OverconstrainedError' && source === 'microphone') return 'Selected microphone is unavailable. Choose another input in Mic settings.';
    if (error.name === 'NotSupportedError') {
      return source === 'screen'
        ? 'Screen recording is not supported'
        : 'Microphone recording is not supported';
    }
  }
  return source === 'screen'
    ? 'Could not start screen capture'
    : 'Could not start the microphone';
}

function uploadError(): string {
  return 'Could not upload the recording. Try again.';
}

export function VideoRecorder({
  problemId,
  onRecordingStart,
  ref,
}: {
  problemId: number;
  onRecordingStart?: () => void;
  ref?: Ref<VideoRecorderHandle>;
}) {
  const [phase, setPhaseState] = useState<Phase>('idle');
  const [elapsed, setElapsedState] = useState(0);
  const [previewUrl, setPreviewUrlState] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [microphoneId, setMicrophoneId] = useState('');
  const [microphoneGain, setMicrophoneGain] = useState(0);
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [browserProcessing, setBrowserProcessing] = useState(true);
  const [micOpen, setMicOpen] = useState(false);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [microphoneError, setMicrophoneError] = useState('');
  const [microphoneAccessPending, setMicrophoneAccessPending] = useState(false);
  const [sizeLimited, setSizeLimited] = useState(false);
  const capturedBytes = useRef(0);
  const phaseRef = useRef<Phase>('idle');
  const elapsedRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const processedAudioRef = useRef<Awaited<ReturnType<typeof prepareRecordingAudio>> | null>(null);
  const displayEndedRef = useRef<DisplayEndedListener | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const serverIdRef = useRef<number | null>(null);
  const attachedRef = useRef(false);
  const disposedRef = useRef(false);
  const clock = useRef(new RecordingClock());
  const stopResolveRef = useRef<((blob: Blob | null) => void) | null>(null);
  const stopPromiseRef = useRef<Promise<Blob | null> | null>(null);
  const uploadPromiseRef = useRef<Promise<VideoRecordingSelection> | null>(null);

  const refreshMicrophones = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setMicrophoneError('Microphone selection requires a supported browser on localhost or HTTPS.');
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (disposedRef.current) return;
      setMicrophones(devices.filter((device) => device.kind === 'audioinput'));
      setMicrophoneError('');
    } catch {
      if (!disposedRef.current) setMicrophoneError('Could not list microphones. Try refreshing the list.');
    }
  }, []);

  const allowMicrophoneAccess = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicrophoneError('Microphone access requires a supported browser on localhost or HTTPS.');
      return;
    }
    setMicrophoneAccessPending(true);
    setMicrophoneError('');
    try {
      // Permission reveals device names and the full input list. Do not keep the mic active.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.getTracks().forEach((track) => track.stop());
      if (!disposedRef.current) await refreshMicrophones();
    } catch (err) {
      if (!disposedRef.current) setMicrophoneError(
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone access is blocked. Allow it in your browser’s site settings, then try again.'
          : captureError(err, 'microphone'),
      );
    } finally {
      if (!disposedRef.current) setMicrophoneAccessPending(false);
    }
  }, [refreshMicrophones]);

  useEffect(() => {
    const devices = navigator.mediaDevices;
    if (!devices?.addEventListener) return;
    const refresh = () => { void refreshMicrophones(); };
    devices.addEventListener('devicechange', refresh);
    return () => devices.removeEventListener('devicechange', refresh);
  }, [refreshMicrophones]);

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const setElapsed = useCallback((next: number) => {
    elapsedRef.current = next;
    setElapsedState(next);
  }, []);

  const setPreviewUrl = useCallback((next: string | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = next;
    setPreviewUrlState(next);
  }, []);

  const stopStream = useCallback(() => {
    const ended = displayEndedRef.current;
    if (ended) {
      ended.track.removeEventListener('ended', ended.handler);
      displayEndedRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
    microphoneStreamRef.current = null;
    processedAudioRef.current?.close();
    processedAudioRef.current = null;
  }, []);

  const resetLocal = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          clock.current.pause();
          recorder.stop();
        } catch {
          // already stopped
        }
      }
    }
    recorderRef.current = null;
    stopStream();
    setPreviewUrl(null);
    chunksRef.current = [];
    blobRef.current = null;
    serverIdRef.current = null;
    clock.current.reset();
    stopResolveRef.current = null;
    stopPromiseRef.current = null;
    uploadPromiseRef.current = null;
    setElapsed(0);
    setError('');
    setSizeLimited(false);
    capturedBytes.current = 0;
    setPhase('idle');
  }, [setElapsed, setPhase, setPreviewUrl, stopStream]);

  const deleteServerDraft = useCallback((id: number) => {
    void fetch(`/api/recordings/${id}`, { method: 'DELETE', keepalive: true }).catch(() => {});
  }, []);

  const start = useCallback(async () => {
    if (
      phaseRef.current === 'requesting' ||
      phaseRef.current === 'recording' ||
      phaseRef.current === 'paused' ||
      phaseRef.current === 'processing'
    ) {
      return;
    }
    if (
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices?.getDisplayMedia ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError('Screen recording is not supported in this browser');
      setPhase('error');
      return;
    }
    if (serverIdRef.current !== null) {
      deleteServerDraft(serverIdRef.current);
      serverIdRef.current = null;
    }
    setPreviewUrl(null);
    blobRef.current = null;
    attachedRef.current = false;
    stopPromiseRef.current = null;
    uploadPromiseRef.current = null;
    setError('');
    setSizeLimited(false);
    capturedBytes.current = 0;
    setPhase('requesting');

    let displayStream: MediaStream;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia(SCREEN_CAPTURE_OPTIONS);
    } catch (err) {
      if (disposedRef.current) return;
      stopStream();
      setError(captureError(err, 'screen'));
      setPhase('error');
      return;
    }
    if (disposedRef.current) {
      displayStream.getTracks().forEach((track) => track.stop());
      return;
    }

    let microphoneStream: MediaStream;
    try {
      microphoneStream = await navigator.mediaDevices.getUserMedia(microphoneCaptureOptions(microphoneId, echoCancellation, browserProcessing));
    } catch (err) {
      displayStream.getTracks().forEach((track) => track.stop());
      if (disposedRef.current) return;
      stopStream();
      setError(captureError(err, 'microphone'));
      setPhase('error');
      return;
    }
    if (disposedRef.current) {
      displayStream.getTracks().forEach((track) => track.stop());
      microphoneStream.getTracks().forEach((track) => track.stop());
      return;
    }
    microphoneStreamRef.current = microphoneStream;
    displayStream.getAudioTracks().forEach((track) => track.stop());

    const videoTracks = displayStream.getVideoTracks();
    if (videoTracks.length === 0) {
      displayStream.getTracks().forEach((track) => track.stop());
      stopStream();
      setError('No screen video was captured');
      setPhase('error');
      return;
    }

    try {
      const processed = await prepareRecordingAudio(microphoneStream, microphoneGain);
      if (disposedRef.current) {
        processed.close();
        displayStream.getTracks().forEach((track) => track.stop());
        stopStream();
        return;
      }
      processedAudioRef.current = processed;
    } catch {
      displayStream.getTracks().forEach((track) => track.stop());
      stopStream();
      setError('Could not prepare microphone audio. Try recording again.');
      setPhase('error');
      return;
    }
    const audioTrack = processedAudioRef.current.stream.getAudioTracks()[0];
    if (!audioTrack) {
      displayStream.getTracks().forEach((track) => track.stop());
      stopStream(); setError('No microphone audio was captured. Choose another microphone.'); setPhase('error'); return;
    }
    try { videoTracks[0].contentHint = 'detail'; audioTrack.contentHint = 'speech'; } catch { /* Optional hints are not supported in every browser. */ }

    const stream = new MediaStream([
      ...videoTracks,
      ...(audioTrack ? [audioTrack] : []),
    ]);
    streamRef.current = stream;

    const screenTrack = videoTracks[0];
    const onScreenEnded = () => {
      const recorder = recorderRef.current;
      if (!recorder || recorder.state === 'inactive') return;
      setPhase('processing');
      try {
        clock.current.pause();
        recorder.stop();
      } catch {
        setError('Could not stop the recording');
        setPhase('error');
      }
    };
    screenTrack.addEventListener('ended', onScreenEnded);
    displayEndedRef.current = { track: screenTrack, handler: onScreenEnded };

    let recorder: MediaRecorder;
    try {
      recorder = createScreenRecorder(stream);
    } catch {
      stopStream();
      setError('Could not start the recorder');
      setPhase('error');
      return;
    }

    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunksRef.current.push(event.data);
        capturedBytes.current += event.data.size;
        if (capturedBytes.current >= RECORDING_SIZE_STOP_BYTES && recorder.state !== 'inactive') {
          setSizeLimited(true); setPhase('processing');
          clock.current.pause();
          recorder.stop();
        }
      }
    };
    recorder.onerror = () => {
      clock.current.pause();
      stopStream();
      blobRef.current = null;
      stopPromiseRef.current = null;
      const resolve = stopResolveRef.current;
      stopResolveRef.current = null;
      resolve?.(null);
      setError('Recording failed. Try again.');
      setPhase('error');
    };
    recorder.onstop = () => {
      clock.current.pause();
      void (async () => {
        stopStream();
        const durationMs = Math.max(1, clock.current.elapsed());
        setElapsed(Math.max(1, Math.min(MAX_RECORDING_SECONDS, Math.floor(durationMs / 1000))));
        const chunks = chunksRef.current;
        chunksRef.current = [];
        let blob = new Blob(chunks, {
          type: recorder.mimeType || 'video/webm',
        });
        if (
          blob.size > 0 &&
          blob.type.startsWith('video/webm')
        ) {
          try {
            blob = await finalizeRecordingWebm(blob, durationMs);
          } catch {
            // keep the unpatched blob when metadata can't be written
          }
        }
        stopPromiseRef.current = null;

        if (blob.size > MAX_VIDEO_BYTES) {
          blobRef.current = null;
          setError('Recording is too large to save');
          setPhase('error');
          const resolve = stopResolveRef.current;
          stopResolveRef.current = null;
          resolve?.(null);
          return;
        }

        blobRef.current = blob.size > 0 ? blob : null;
        if (blob.size > 0) {
          setPreviewUrl(URL.createObjectURL(blob));
          setPhase('ready');
        } else {
          setError('No video was captured. Try again.');
          setPhase('error');
        }

        const resolve = stopResolveRef.current;
        stopResolveRef.current = null;
        resolve?.(blob.size > 0 ? blob : null);
      })();
    };

    try {
      recorder.start(1000);
    } catch {
      stopStream(); setError('Could not start the recorder'); setPhase('error'); return;
    }
    clock.current.start();
    setElapsed(0);
    setPhase('recording');
    onRecordingStart?.();
  }, [
    deleteServerDraft,
    microphoneId,
    microphoneGain,
    echoCancellation,
    browserProcessing,
    onRecordingStart,
    setElapsed,
    setPhase,
    setPreviewUrl,
    stopStream,
  ]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    setPhase('processing');
    try {
      clock.current.pause();
      recorder.stop();
    } catch {
      setError('Could not stop the recording');
      setPhase('error');
    }
  }, [setPhase]);

  const togglePause = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    try {
      if (phaseRef.current === 'recording' && recorder.state === 'recording') {
        recorder.pause();
        clock.current.pause();
        setElapsed(Math.floor(clock.current.elapsed() / 1000));
        setPhase('paused'); setError('');
      } else if (phaseRef.current === 'paused' && recorder.state === 'paused') {
        recorder.resume();
        clock.current.resume();
        setPhase('recording'); setError('');
      }
    } catch { setError('Could not pause or resume. You can still stop and save the recording.'); }
  }, [setElapsed, setPhase]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const tick = () => {
      const next = Math.floor(clock.current.elapsed() / 1000);
      setElapsed(next);
      if (next >= MAX_RECORDING_SECONDS) {
        stop();
        return;
      }
      if (displayEndedRef.current?.track.readyState === 'ended') stop();
    };
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [phase, setElapsed, stop]);

  useEffect(() => {
    disposedRef.current = false;
    const captureClock = clock.current;
    return () => {
      disposedRef.current = true;
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') {
          try {
            captureClock.pause();
            recorder.stop();
          } catch {
            // already stopped
          }
        }
      }
      stopStream();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const id = serverIdRef.current;
      if (id !== null && !attachedRef.current) deleteServerDraft(id);
    };
  }, [deleteServerDraft, problemId, stopStream]);

  const stopAndGetBlob = useCallback(async (): Promise<Blob | null> => {
    if (blobRef.current) return blobRef.current;
    if (stopPromiseRef.current) return stopPromiseRef.current;
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return null;

    stopPromiseRef.current = new Promise<Blob | null>((resolve) => {
      stopResolveRef.current = resolve;
    });
    setPhase('processing');
    try {
      clock.current.pause();
      recorder.stop();
    } catch {
      stopPromiseRef.current = null;
      stopResolveRef.current = null;
      return null;
    }
    return stopPromiseRef.current;
  }, [setPhase]);

  const upload = useCallback(
    async (blob: Blob): Promise<VideoRecordingSelection> => {
      const durationSeconds = Math.max(
        1,
        Math.min(MAX_RECORDING_SECONDS, elapsedRef.current),
      );
      try {
        const response = await fetch('/api/recordings', {
          method: 'POST',
          headers: {
            'Content-Type': blob.type || 'video/webm',
            'X-Problem-Id': String(problemId),
            'X-Recording-Duration': String(durationSeconds),
          },
          body: blob,
        });
        const data = (await response.json().catch(() => ({}))) as {
          recordingId?: unknown;
          error?: unknown;
        };
        if (!response.ok || !Number.isInteger(data.recordingId)) {
          return {
            id: null,
            error: typeof data.error === 'string' ? data.error : uploadError(),
          };
        }
        serverIdRef.current = data.recordingId as number;
        return { id: data.recordingId as number };
      } catch {
        return { id: null, error: uploadError() };
      }
    },
    [problemId],
  );

  const getRecordingId = useCallback(async (): Promise<VideoRecordingSelection> => {
    let blob = blobRef.current;
    if (!blob) blob = await stopAndGetBlob();
    if (!blob) return { id: null };
    if (serverIdRef.current !== null) return { id: serverIdRef.current };
    if (uploadPromiseRef.current) return uploadPromiseRef.current;

    const promise = upload(blob);
    uploadPromiseRef.current = promise;
    const result = await promise;
    uploadPromiseRef.current = null;
    return result;
  }, [stopAndGetBlob, upload]);

  const clearAfterLog = useCallback(() => {
    attachedRef.current = true;
    resetLocal();
  }, [resetLocal]);

  const clearDraft = useCallback(() => {
    const id = serverIdRef.current;
    resetLocal();
    if (id !== null) deleteServerDraft(id);
  }, [deleteServerDraft, resetLocal]);

  useImperativeHandle(
    ref,
    () => ({ getRecordingId, clearAfterLog, clearDraft }),
    [clearAfterLog, clearDraft, getRecordingId],
  );

  return (
    <div
      role="group"
      aria-label="Solve replay recording"
      data-testid="video-recorder"
      className={cn(
        'flex items-center gap-1.5 rounded-lg border bg-panel px-1.5 py-1 text-xs',
        phase === 'recording' || phase === 'processing'
          ? 'border-rose-500/50'
          : phase === 'paused' ? 'border-amber-400/50' : 'border-panel-border',
      )}
    >
      {(phase === 'idle' || phase === 'ready' || phase === 'error') && (
        <details className="relative" onToggle={(event) => {
          setMicOpen(event.currentTarget.open);
          if (event.currentTarget.open) void refreshMicrophones();
        }}>
          <summary aria-label="Recording microphone settings" title="Choose microphone" className="cursor-pointer list-none rounded px-1.5 py-0.5 text-muted hover:text-white">Mic ▾</summary>
          <div className="absolute right-0 top-full z-40 mt-2 max-h-[75dvh] w-80 max-w-[90vw] space-y-3 overflow-y-auto rounded-lg border border-panel-border bg-panel p-3 shadow-xl">
            <label className="block space-y-1 text-xs text-muted">
              Microphone
              <select aria-label="Recording microphone" value={microphoneId} onChange={(event) => setMicrophoneId(event.target.value)} className="w-full rounded border border-panel-border bg-panel p-2 text-xs text-white">
                <option value="">System default microphone</option>
                {microphoneId && !microphones.some((device) => device.deviceId === microphoneId) && <option value={microphoneId}>Selected microphone (unavailable)</option>}
                {microphones.filter((device) => device.deviceId && device.deviceId !== 'default').map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={microphoneAccessPending} onClick={() => void allowMicrophoneAccess()} className="rounded border border-accent/40 px-2 py-1 text-xs text-accent disabled:opacity-50">
                {microphoneAccessPending ? 'Waiting for permission…' : 'Allow microphone access'}
              </button>
              <button type="button" onClick={() => void refreshMicrophones()} className="rounded border border-panel-border px-2 py-1 text-xs text-muted">Refresh</button>
            </div>
            {micOpen && <MicrophoneTest key={microphoneId} deviceId={microphoneId} gainDb={microphoneGain} onGainChange={setMicrophoneGain} echoCancellation={echoCancellation} onEchoCancellationChange={setEchoCancellation} browserProcessing={browserProcessing} onBrowserProcessingChange={setBrowserProcessing} />}
            <p className="text-[11px] leading-relaxed text-muted">Allow microphone access to reveal all available inputs and their names. This does not start a recording.</p>
            <p className="text-[11px] leading-relaxed text-muted">Choose your physical microphone, not a speaker/monitor input. If it is missing after allowing access, check your browser and system input settings, then refresh. Your selected browser processing and echo settings are requested; a bass filter reduces desk and keyboard rumble. Headphones help prevent speaker feedback.</p>
            <p className="text-[11px] leading-relaxed text-muted">Sharp screen capture creates larger files. Recording stops near the 500 MB limit so you can save it.</p>
            {microphoneError && <p role="status" className="text-[11px] text-amber-200">{microphoneError}</p>}
          </div>
        </details>
      )}
      {phase === 'idle' && (
        <button
          type="button"
          data-testid="video-record-button"
          onClick={() => void start()}
          title="Records this tab and your microphone"
          className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-slate-100"
        >
          <span className="size-2 rounded-full bg-rose-500" aria-hidden="true" />
          Record
        </button>
      )}

      {phase === 'requesting' && (
        <span className="px-1 text-[11px] text-muted">Choose screen + mic…</span>
      )}

      {(phase === 'recording' || phase === 'paused') && (
        <>
          <span className={cn('size-2 rounded-full', phase === 'paused' ? 'bg-amber-400' : 'animate-pulse bg-rose-500')} aria-hidden="true" />
          <span
            role="timer"
            aria-label="Recording time"
            data-testid="video-elapsed"
            className="min-w-10 text-center font-mono text-sm tabular-nums text-slate-100"
          >
            {formatTimerClock(elapsed)}
          </span>
          {phase === 'paused' && <span role="status" className="text-[11px] text-amber-200">Paused</span>}
          <button
            type="button"
            data-testid="video-pause-button"
            aria-label={phase === 'paused' ? 'Resume recording' : 'Pause recording'}
            title={phase === 'paused' ? 'Resume video and microphone recording' : 'Pause video and microphone recording; screen sharing stays connected'}
            onClick={togglePause}
            className="cursor-pointer rounded border border-panel-border px-1.5 py-0.5 text-[11px] text-slate-200 transition-colors hover:border-accent hover:text-accent"
          >
            {phase === 'paused' ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            data-testid="video-stop-button"
            onClick={stop}
            className="cursor-pointer rounded border border-panel-border px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:border-rose-500/60 hover:text-rose-300"
          >
            Stop
          </button>
        </>
      )}

      {(phase === 'recording' || phase === 'paused') && error && <span role="status" className="max-w-44 text-[10px] text-amber-200">{error}</span>}

      {phase === 'processing' && (
        <span className="px-1 text-[11px] text-muted">Saving video…</span>
      )}

      {phase === 'ready' && sizeLimited && <span role="status" className="max-w-44 text-[10px] text-amber-200">Size limit reached. Log the attempt to save this recording.</span>}

      {phase === 'ready' && previewUrl && (
        <>
          <video
            data-testid="video-preview"
            controls
            playsInline
            preload="metadata"
            src={previewUrl}
            className="h-10 w-28 max-w-full rounded object-cover"
          />
          <button
            type="button"
            data-testid="video-discard-button"
            onClick={clearDraft}
            aria-label="Discard recording"
            title="Discard recording"
            className="cursor-pointer rounded px-1.5 py-0.5 text-sm leading-none text-muted transition-colors hover:text-rose-300"
          >
            ×
          </button>
        </>
      )}

      {phase === 'error' && (
        <>
          <span
            className="max-w-44 truncate text-[11px] text-rose-300"
            title={error}
          >
            {error}
          </span>
          <button
            type="button"
            onClick={() => void start()}
            className="cursor-pointer rounded border border-panel-border px-1.5 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-accent hover:text-accent"
          >
            Retry
          </button>
        </>
      )}
    </div>
  );
}

'use client';

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from 'react';
import fixWebmDuration from 'fix-webm-duration';
import { cn } from '@/lib/cn';
import { MAX_RECORDING_SECONDS, MAX_VIDEO_BYTES } from '@/lib/recording';
import { formatTimerClock } from '@/lib/solve-timer';

type Phase = 'idle' | 'requesting' | 'recording' | 'processing' | 'ready' | 'error';

const MAX_WEBM_PATCH_BYTES = 150_000_000;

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

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
  'video/x-matroska',
];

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

function createRecorder(stream: MediaStream, mimeType: string | undefined): MediaRecorder {
  const options: MediaRecorderOptions = {
    videoBitsPerSecond: 400_000,
    audioBitsPerSecond: 48_000,
    ...(mimeType ? { mimeType } : {}),
  };
  try {
    return new MediaRecorder(stream, options);
  } catch {
    if (mimeType) {
      try {
        return new MediaRecorder(stream, { mimeType });
      } catch {
        // fall through to the browser default
      }
    }
    return new MediaRecorder(stream);
  }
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
  const phaseRef = useRef<Phase>('idle');
  const elapsedRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const displayEndedRef = useRef<DisplayEndedListener | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const serverIdRef = useRef<number | null>(null);
  const attachedRef = useRef(false);
  const disposedRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const stopResolveRef = useRef<((blob: Blob | null) => void) | null>(null);
  const stopPromiseRef = useRef<Promise<Blob | null> | null>(null);
  const uploadPromiseRef = useRef<Promise<VideoRecordingSelection> | null>(null);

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
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context) void context.close().catch(() => {});
  }, []);

  const resetLocal = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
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
    startedAtRef.current = null;
    stopResolveRef.current = null;
    stopPromiseRef.current = null;
    uploadPromiseRef.current = null;
    setElapsed(0);
    setError('');
    setPhase('idle');
  }, [setElapsed, setPhase, setPreviewUrl, stopStream]);

  const deleteServerDraft = useCallback((id: number) => {
    void fetch(`/api/recordings/${id}`, { method: 'DELETE', keepalive: true }).catch(() => {});
  }, []);

  const start = useCallback(async () => {
    if (
      phaseRef.current === 'requesting' ||
      phaseRef.current === 'recording' ||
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
    if (typeof AudioContext !== 'undefined') {
      try {
        const context = new AudioContext();
        audioContextRef.current = context;
        void context.resume().catch(() => {});
      } catch {
        audioContextRef.current = null;
      }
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
    setPhase('requesting');

    let displayStream: MediaStream;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 12, max: 15 } },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
      } as DisplayMediaStreamOptions);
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
      microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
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

    const videoTracks = displayStream.getVideoTracks();
    if (videoTracks.length === 0) {
      displayStream.getTracks().forEach((track) => track.stop());
      stopStream();
      setError('No screen video was captured');
      setPhase('error');
      return;
    }

    let audioTrack = microphoneStream.getAudioTracks()[0];
    const context = audioContextRef.current;
    if (context && audioTrack) {
      try {
        if (context.state !== 'running') await context.resume();
      } catch {
        // the raw microphone track is used when audio processing can't start
      }
      if (context.state === 'running') {
        try {
          const source = context.createMediaStreamSource(microphoneStream);
          const toMono = context.createGain();
          toMono.channelCount = 1;
          toMono.channelCountMode = 'explicit';
          toMono.channelInterpretation = 'speakers';
          const highpass = context.createBiquadFilter();
          highpass.type = 'highpass';
          highpass.frequency.value = 120;
          highpass.Q.value = 0.707;
          const rumble = context.createBiquadFilter();
          rumble.type = 'peaking';
          rumble.frequency.value = 80;
          rumble.Q.value = 2;
          rumble.gain.value = -18;
          const toStereo = context.createGain();
          toStereo.channelCount = 2;
          toStereo.channelCountMode = 'explicit';
          toStereo.channelInterpretation = 'speakers';
          const destination = context.createMediaStreamDestination();
          source.connect(toMono);
          toMono.connect(highpass);
          highpass.connect(rumble);
          rumble.connect(toStereo);
          toStereo.connect(destination);
          const stereo = destination.stream.getAudioTracks()[0];
          if (stereo) audioTrack = stereo;
        } catch {
          // keep the raw microphone track
        }
      }
    }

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
        recorder.stop();
      } catch {
        setError('Could not stop the recording');
        setPhase('error');
      }
    };
    screenTrack.addEventListener('ended', onScreenEnded);
    displayEndedRef.current = { track: screenTrack, handler: onScreenEnded };

    const mimeType = MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
    let recorder: MediaRecorder;
    try {
      recorder = createRecorder(stream, mimeType);
    } catch {
      stopStream();
      setError('Could not start the recorder');
      setPhase('error');
      return;
    }

    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onerror = () => {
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
      void (async () => {
        stopStream();
        const durationMs =
          startedAtRef.current !== null
            ? Math.max(1, Date.now() - startedAtRef.current)
            : Math.max(1, elapsedRef.current * 1000);
        if (startedAtRef.current !== null) {
          setElapsed(
            Math.max(
              1,
              Math.min(MAX_RECORDING_SECONDS, Math.floor(durationMs / 1000)),
            ),
          );
        }
        const chunks = chunksRef.current;
        chunksRef.current = [];
        let blob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || 'video/webm',
        });
        if (
          blob.size > 0 &&
          blob.size <= MAX_WEBM_PATCH_BYTES &&
          blob.type.startsWith('video/webm')
        ) {
          try {
            blob = await fixWebmDuration(blob, durationMs, { logger: false });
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

    startedAtRef.current = Date.now();
    setElapsed(0);
    setPhase('recording');
    recorder.start(1000);
    onRecordingStart?.();
  }, [
    deleteServerDraft,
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
      recorder.stop();
    } catch {
      setError('Could not stop the recording');
      setPhase('error');
    }
  }, [setPhase]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const tick = () => {
      if (startedAtRef.current === null) return;
      const next = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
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
    return () => {
      disposedRef.current = true;
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') {
          try {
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
          : 'border-panel-border',
      )}
    >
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

      {phase === 'recording' && (
        <>
          <span className="size-2 animate-pulse rounded-full bg-rose-500" aria-hidden="true" />
          <span
            role="timer"
            aria-label="Recording time"
            data-testid="video-elapsed"
            className="min-w-10 text-center font-mono text-sm tabular-nums text-slate-100"
          >
            {formatTimerClock(elapsed)}
          </span>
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

      {phase === 'processing' && (
        <span className="px-1 text-[11px] text-muted">Saving video…</span>
      )}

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

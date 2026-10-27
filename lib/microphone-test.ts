import { prepareRecordingAudio } from './recording-audio';
import { microphoneCaptureOptions } from './recording-capture';

export const MIC_TEST_SECONDS = 15;
type Audio = Awaited<ReturnType<typeof prepareRecordingAudio>>;

/** A bounded, local-only mic test. Disposal also cancels pending permission/setup. */
export class MicrophoneTestSession {
  private disposed = false;
  private input: MediaStream | null = null;
  private audio: Audio | null = null;
  private recorder: MediaRecorder | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private gainDb: number;
  private startedAt = 0;
  private chunks: Blob[] = [];

  constructor(private options: {
    deviceId: string;
    gainDb: number;
    maxSeconds?: number;
    echoCancellation?: boolean;
    browserProcessing?: boolean;
    onCaptureSettings?: (settings: MediaTrackSettings) => void;
    onLevel: (level: ReturnType<Audio['levels']>, elapsed: number) => void;
    onComplete: (blob: Blob, durationMs: number) => void;
    onError: (error: unknown) => void;
  }) { this.gainDb = options.gainDb; }

  async start() {
    try {
      const input = await navigator.mediaDevices.getUserMedia(microphoneCaptureOptions(this.options.deviceId, this.options.echoCancellation, this.options.browserProcessing));
      if (this.disposed) { input.getTracks().forEach((track) => track.stop()); return; }
      this.input = input;
      this.options.onCaptureSettings?.(input.getAudioTracks?.()[0]?.getSettings?.() ?? {});
      const audio = await prepareRecordingAudio(input, this.gainDb);
      if (this.disposed) { audio.close(); return; }
      this.audio = audio;
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((mime) => MediaRecorder.isTypeSupported(mime));
      const recorder = new MediaRecorder(audio.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 96_000 });
      this.recorder = recorder;
      recorder.ondataavailable = (event) => { if (!this.disposed && event.data.size) this.chunks.push(event.data); };
      recorder.onstop = () => {
        if (!this.disposed) this.options.onComplete(new Blob(this.chunks, { type: recorder.mimeType }), performance.now() - this.startedAt);
        this.chunks = [];
      };
      recorder.onerror = () => {
        if (this.disposed) return;
        this.options.onError(new Error('Microphone test recording failed. Please try again.'));
        this.dispose();
      };
      this.startedAt = performance.now();
      recorder.start(250);
      this.timer = setInterval(() => this.options.onLevel(audio.levels(), Math.floor((performance.now() - this.startedAt) / 1000)), 100);
      this.deadline = setTimeout(() => this.stop(), (Number.isFinite(this.options.maxSeconds) ? Math.max(1, Math.min(600, this.options.maxSeconds!)) : MIC_TEST_SECONDS) * 1000);
    } catch (error) {
      if (!this.disposed) this.options.onError(error);
      this.dispose();
    }
  }

  setGain(db: number) { this.gainDb = db; this.audio?.setGain(db); }

  private release() {
    if (this.timer) clearInterval(this.timer);
    if (this.deadline) clearTimeout(this.deadline);
    this.timer = null; this.deadline = null;
    this.input?.getTracks().forEach((track) => track.stop());
    this.input = null;
    this.audio?.close(); this.audio = null;
  }

  stop() {
    const recording = this.recorder?.state === 'recording';
    if (recording) this.recorder!.stop();
    this.release();
    return recording;
  }

  dispose() { this.disposed = true; this.stop(); this.chunks = []; }
}

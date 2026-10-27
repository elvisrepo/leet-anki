import { MAX_VIDEO_BYTES } from './recording';

// Leave space for the final encoder chunk and container metadata.
export const RECORDING_SIZE_STOP_BYTES = MAX_VIDEO_BYTES - 20_000_000;
export const SCREEN_CAPTURE_OPTIONS: DisplayMediaStreamOptions = {
  video: { frameRate: { ideal: 12, max: 15 } }, audio: false,
  ...{ preferCurrentTab: true, selfBrowserSurface: 'include' },
};
export function microphoneCaptureOptions(deviceId = '', echoCancellation = true, browserProcessing = true): MediaStreamConstraints {
  return { audio: {
    echoCancellation, noiseSuppression: browserProcessing, autoGainControl: browserProcessing,
    channelCount: { ideal: 1 }, sampleRate: { ideal: 48_000 },
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
  }, video: false };
}

export function screenRecorderOptions(settings: MediaTrackSettings, mimeType?: string): MediaRecorderOptions {
  const width = Number.isFinite(settings.width) && settings.width! > 0 ? settings.width! : 1920;
  const height = Number.isFinite(settings.height) && settings.height! > 0 ? settings.height! : 1080;
  const fps = Number.isFinite(settings.frameRate) && settings.frameRate! > 0 ? Math.min(15, settings.frameRate!) : 12;
  return {
    videoBitsPerSecond: Math.min(10_000_000, Math.max(3_000_000, Math.ceil(width * height * fps * 0.1 / 100_000) * 100_000)),
    audioBitsPerSecond: 96_000,
    ...(mimeType ? { mimeType } : {}),
  };
}

/** Browser-native recorder; codec fallbacks retain the screen-quality budget. */
export function createScreenRecorder(stream: MediaStream, Recorder: typeof MediaRecorder = MediaRecorder): MediaRecorder {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4', 'video/x-matroska'].filter((type) => Recorder.isTypeSupported(type));
  const settings = stream.getVideoTracks()[0]?.getSettings() ?? {};
  let failure: unknown;
  for (const mimeType of [...candidates, undefined]) {
    const options = screenRecorderOptions(settings, mimeType);
    try { return new Recorder(stream, { ...options, videoKeyFrameIntervalDuration: 2000 } as MediaRecorderOptions); }
    catch (error) { failure = error; }
    try { return new Recorder(stream, options); }
    catch (error) { failure = error; }
  }
  throw failure ?? new Error('No supported screen recorder');
}

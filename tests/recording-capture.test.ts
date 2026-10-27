import { describe, expect, it } from 'vitest';
import { createScreenRecorder, microphoneCaptureOptions, screenRecorderOptions, RECORDING_SIZE_STOP_BYTES, SCREEN_CAPTURE_OPTIONS } from '../lib/recording-capture';
import { MAX_VIDEO_BYTES } from '../lib/recording';

describe('screen recording capture quality', () => {
  it('budgets for actual screen resolution and bounds unusable settings', () => {
    expect(screenRecorderOptions({ width: 3440, height: 1440, frameRate: 12 }).videoBitsPerSecond).toBe(6_000_000);
    const hd = screenRecorderOptions({ width: 1920, height: 1080, frameRate: 12 });
    expect(hd.videoBitsPerSecond).toBeGreaterThanOrEqual(3_000_000);
    expect(hd.audioBitsPerSecond).toBe(96_000);
    expect(screenRecorderOptions({ width: 16_000, height: 9000, frameRate: 120 }).videoBitsPerSecond).toBe(10_000_000);
    expect(Number.isFinite(screenRecorderOptions({ width: NaN, height: Infinity, frameRate: NaN }).videoBitsPerSecond)).toBe(true);
    expect(MAX_VIDEO_BYTES - RECORDING_SIZE_STOP_BYTES).toBeGreaterThanOrEqual(10_000_000);
  });
  it('records only the selected microphone with explicit speech processing', () => {
    expect(SCREEN_CAPTURE_OPTIONS.audio).toBe(false);
    expect(microphoneCaptureOptions('physical-mic')).toEqual({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 }, sampleRate: { ideal: 48000 }, deviceId: { exact: 'physical-mic' } }, video: false });
    expect(microphoneCaptureOptions().audio).not.toHaveProperty('deviceId');
    expect(microphoneCaptureOptions('physical-mic', false, false)).toEqual({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 1 }, sampleRate: { ideal: 48000 }, deviceId: { exact: 'physical-mic' } }, video: false });
    expect(microphoneCaptureOptions('physical-mic', false)).toEqual({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 }, sampleRate: { ideal: 48000 }, deviceId: { exact: 'physical-mic' } }, video: false });
  });
  it('retains the quality budget when codecs or keyframe controls are unsupported', () => {
    const tried: (MediaRecorderOptions & { videoKeyFrameIntervalDuration?: number })[] = [];
    class Recorder {
      static isTypeSupported(type: string) { return type.includes('vp9') || type.includes('vp8'); }
      constructor(_stream: MediaStream, options: MediaRecorderOptions & { videoKeyFrameIntervalDuration?: number }) {
        tried.push(options);
        if (options.mimeType?.includes('vp9') || options.videoKeyFrameIntervalDuration) throw new Error('Unsupported encoder option');
      }
    }
    const stream = { getVideoTracks: () => [{ getSettings: () => ({ width: 3440, height: 1440, frameRate: 12 }) }] } as unknown as MediaStream;
    expect(createScreenRecorder(stream, Recorder as unknown as typeof MediaRecorder)).toBeInstanceOf(Recorder);
    expect(tried.at(-1)?.mimeType).toContain('vp8');
    expect(tried.every((options) => options.videoBitsPerSecond === 6_000_000 && options.audioBitsPerSecond === 96_000)).toBe(true);
  });
});

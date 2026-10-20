import { describe, expect, it } from 'vitest';
import {
  audioMimeBase,
  isSupportedAudioMime,
  MAX_RECORDING_BYTES,
  MAX_RECORDING_SECONDS,
  recordingExtension,
} from '../lib/audio';

describe('audio helpers', () => {
  it('accepts supported recorder mime types with codec parameters', () => {
    expect(isSupportedAudioMime('audio/webm;codecs=opus')).toBe(true);
    expect(isSupportedAudioMime('audio/ogg; codecs=opus')).toBe(true);
    expect(isSupportedAudioMime('audio/mp4')).toBe(true);
    expect(isSupportedAudioMime('video/webm')).toBe(false);
    expect(isSupportedAudioMime('audio/flac')).toBe(false);
  });

  it('normalizes the mime base and maps file extensions', () => {
    expect(audioMimeBase('Audio/WebM;codecs=opus')).toBe('audio/webm');
    expect(recordingExtension('audio/webm;codecs=opus')).toBe('webm');
    expect(recordingExtension('audio/ogg')).toBe('ogg');
    expect(recordingExtension('audio/mp4')).toBe('m4a');
    expect(recordingExtension('audio/mpeg')).toBe('mp3');
    expect(recordingExtension('audio/wav')).toBe('wav');
    expect(recordingExtension('audio/unknown')).toBe('audio');
  });

  it('keeps the largest recording under two hours and 60MB', () => {
    expect(MAX_RECORDING_SECONDS).toBe(7200);
    expect(MAX_RECORDING_BYTES).toBe(60_000_000);
  });
});

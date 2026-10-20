import { describe, expect, it } from 'vitest';
import {
  MAX_AUDIO_BYTES,
  MAX_RECORDING_SECONDS,
  MAX_VIDEO_BYTES,
  isSupportedAudioMime,
  isSupportedRecordingMime,
  isSupportedVideoMime,
  isVideoMime,
  mediaMimeBase,
  recordingExtension,
} from '../lib/recording';

describe('recording helpers', () => {
  it('accepts supported recorder mime types with codec parameters', () => {
    expect(isSupportedAudioMime('audio/webm;codecs=opus')).toBe(true);
    expect(isSupportedAudioMime('audio/ogg; codecs=opus')).toBe(true);
    expect(isSupportedAudioMime('audio/mp4')).toBe(true);
    expect(isSupportedAudioMime('video/webm')).toBe(false);
    expect(isSupportedAudioMime('audio/flac')).toBe(false);

    expect(isSupportedVideoMime('video/webm;codecs=vp9,opus')).toBe(true);
    expect(isSupportedVideoMime('video/mp4')).toBe(true);
    expect(isSupportedVideoMime('video/x-matroska;codecs=avc1')).toBe(true);
    expect(isSupportedVideoMime('video/quicktime')).toBe(false);
    expect(isSupportedVideoMime('audio/webm')).toBe(false);
  });

  it('classifies recordings and normalizes the mime base', () => {
    expect(mediaMimeBase('Video/WebM;codecs=vp9,opus')).toBe('video/webm');
    expect(isSupportedRecordingMime('video/webm;codecs=vp9')).toBe(true);
    expect(isSupportedRecordingMime('audio/webm;codecs=opus')).toBe(true);
    expect(isSupportedRecordingMime('application/octet-stream')).toBe(false);
    expect(isVideoMime('video/webm;codecs=vp9,opus')).toBe(true);
    expect(isVideoMime('audio/webm;codecs=opus')).toBe(false);
  });

  it('maps file extensions', () => {
    expect(recordingExtension('audio/webm;codecs=opus')).toBe('webm');
    expect(recordingExtension('audio/ogg')).toBe('ogg');
    expect(recordingExtension('audio/mp4')).toBe('m4a');
    expect(recordingExtension('audio/mpeg')).toBe('mp3');
    expect(recordingExtension('audio/wav')).toBe('wav');
    expect(recordingExtension('video/webm;codecs=vp9,opus')).toBe('webm');
    expect(recordingExtension('video/mp4')).toBe('mp4');
    expect(recordingExtension('video/ogg')).toBe('ogv');
    expect(recordingExtension('video/x-matroska')).toBe('mkv');
    expect(recordingExtension('application/octet-stream')).toBe('bin');
  });

  it('keeps recordings under two hours with separate audio and video caps', () => {
    expect(MAX_RECORDING_SECONDS).toBe(7200);
    expect(MAX_AUDIO_BYTES).toBe(60_000_000);
    expect(MAX_VIDEO_BYTES).toBe(500_000_000);
  });
});

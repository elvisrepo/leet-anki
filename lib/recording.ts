/** Recording limits shared by the recorder UI, route handlers, and backup validation. */

export const AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
] as const;

export const VIDEO_MIME_TYPES = [
  'video/webm',
  'video/mp4',
  'video/ogg',
  'video/x-matroska',
] as const;

/** 60MB is roughly two hours of legacy Opus speech audio. */
export const MAX_AUDIO_BYTES = 60_000_000;
/** Hard file cap; the recorder stops near it before the two-hour time limit when needed. */
export const MAX_VIDEO_BYTES = 500_000_000;
export const MAX_RECORDING_SECONDS = 2 * 60 * 60;

/** Base64 of a max-size audio recording, rounded up, plus padding slack. */
export const MAX_AUDIO_BASE64_CHARS = Math.ceil(MAX_AUDIO_BYTES / 3) * 4 + 4;

export function mediaMimeBase(mimeType: string): string {
  return mimeType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

export function isSupportedAudioMime(mimeType: string): boolean {
  return (AUDIO_MIME_TYPES as readonly string[]).includes(mediaMimeBase(mimeType));
}

export function isSupportedVideoMime(mimeType: string): boolean {
  return (VIDEO_MIME_TYPES as readonly string[]).includes(mediaMimeBase(mimeType));
}

export function isSupportedRecordingMime(mimeType: string): boolean {
  return isSupportedVideoMime(mimeType) || isSupportedAudioMime(mimeType);
}

export function isVideoMime(mimeType: string): boolean {
  return mediaMimeBase(mimeType).startsWith('video/');
}

export function recordingExtension(mimeType: string): string {
  switch (mediaMimeBase(mimeType)) {
    case 'audio/webm':
    case 'video/webm':
      return 'webm';
    case 'audio/ogg':
      return 'ogg';
    case 'video/ogg':
      return 'ogv';
    case 'audio/mp4':
      return 'm4a';
    case 'video/mp4':
      return 'mp4';
    case 'audio/mpeg':
      return 'mp3';
    case 'audio/wav':
      return 'wav';
    case 'video/x-matroska':
      return 'mkv';
    default:
      return 'bin';
  }
}

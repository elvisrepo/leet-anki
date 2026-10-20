/** Audio recording limits shared by the recorder UI, route handlers, and backup validation. */

export const AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
] as const;

/** 60MB is roughly two hours of Opus speech audio at the recorder's target bitrate. */
export const MAX_RECORDING_BYTES = 60_000_000;
export const MAX_RECORDING_SECONDS = 2 * 60 * 60;

/** Base64 of a max-size recording, rounded up, plus padding slack. */
export const MAX_RECORDING_BASE64_CHARS = Math.ceil(MAX_RECORDING_BYTES / 3) * 4 + 4;

export function audioMimeBase(mimeType: string): string {
  return mimeType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

export function isSupportedAudioMime(mimeType: string): boolean {
  return (AUDIO_MIME_TYPES as readonly string[]).includes(audioMimeBase(mimeType));
}

export function recordingExtension(mimeType: string): string {
  switch (audioMimeBase(mimeType)) {
    case 'audio/webm':
      return 'webm';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/mp4':
      return 'm4a';
    case 'audio/mpeg':
      return 'mp3';
    case 'audio/wav':
      return 'wav';
    default:
      return 'audio';
  }
}

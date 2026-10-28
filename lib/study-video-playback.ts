export interface VideoTarget { seconds: number; videoId?: string; play: boolean }
export interface VideoPlaybackPlayer {
  getVideoData(): { video_id: string };
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  cueVideoById(options: { videoId: string; startSeconds: number }): void;
  loadVideoById(options: { videoId: string; startSeconds: number }): void;
}
/** Keep the most recent navigation request until the iframe is ready. */
export function createVideoPlayback(initial: VideoTarget) {
  let player: VideoPlaybackPlayer | null = null, target = initial;
  const apply = () => {
    if (!player) return;
    const videoId = target.videoId || player.getVideoData().video_id;
    if (!target.play && videoId) { player.cueVideoById({ videoId, startSeconds: target.seconds }); return; }
    if (target.videoId && player.getVideoData().video_id !== target.videoId) {
      const options = { videoId: target.videoId, startSeconds: target.seconds };
      if (target.play) player.loadVideoById(options); else player.cueVideoById(options);
    } else {
      player.seekTo(target.seconds, true);
      if (target.play) player.playVideo();
    }
  };
  return {
    ready(value: VideoPlaybackPlayer) { player = value; apply(); },
    request(value: VideoTarget) { target = value; apply(); },
    retry() { target = { ...target, play: true }; apply(); },
    dispose() { player = null; },
  };
}
export const STUDY_VIDEO_SEEK = 'study-video-seek';
export interface StudyVideoSeek { unitId: string; seconds: number; videoId?: string }

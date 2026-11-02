export interface VideoTarget { seconds: number; videoId?: string; play: boolean }
export interface VideoPlaylist { list: string; index?: number }
export interface VideoPlaylistTarget { listType: 'playlist'; list: string; index: number; startSeconds: number }
export interface VideoPlaybackPlayer {
  getVideoData(): { video_id: string };
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  cueVideoById(options: { videoId: string; startSeconds: number }): void;
  loadVideoById(options: { videoId: string; startSeconds: number }): void;
  getPlaylist?(): string[];
  getPlaylistIndex?(): number;
  cuePlaylist?(options: VideoPlaylistTarget): void;
  loadPlaylist?(options: VideoPlaylistTarget): void;
}
/** Resolve saved video IDs against the playlist without replacing its queue with a single video. */
export function createVideoPlayback(initial: VideoTarget, playlist?: VideoPlaylist) {
  let player: VideoPlaybackPlayer | null = null, target = initial, pending = true, queued = false;
  const apply = (): boolean => {
    if (!player) return false;
    if (!pending) return true;
    const currentVideo = player.getVideoData().video_id;
    if (playlist && player.cuePlaylist && player.loadPlaylist) {
      const videos = player.getPlaylist?.() ?? [];
      const index = target.videoId ? videos.indexOf(target.videoId) : Math.max(0, player.getPlaylistIndex?.() ?? playlist.index ?? 0);
      // Playlist metadata may arrive after onReady. Queue once, then resolve on state change/poll.
      if (target.videoId && !videos.length) {
        if (!queued) {
          queued = true;
          player.cuePlaylist({ listType: 'playlist', list: playlist.list, index: playlist.index ?? 0, startSeconds: target.seconds });
        }
        return !pending;
      }
      if (index >= 0) {
        pending = false;
        if (target.play && (!target.videoId || currentVideo === target.videoId)) {
          player.seekTo(target.seconds, true); player.playVideo();
        } else {
          const options: VideoPlaylistTarget = { listType: 'playlist', list: playlist.list, index, startSeconds: target.seconds };
          if (target.play) player.loadPlaylist(options); else player.cuePlaylist(options);
        }
        return true;
      }
    }
    pending = false;
    const videoId = target.videoId || currentVideo;
    if (!target.play && videoId) { player.cueVideoById({ videoId, startSeconds: target.seconds }); return true; }
    if (target.videoId && currentVideo !== target.videoId) {
      player.loadVideoById({ videoId: target.videoId, startSeconds: target.seconds });
    } else {
      player.seekTo(target.seconds, true);
      if (target.play) player.playVideo();
    }
    return true;
  };
  return {
    ready(value: VideoPlaybackPlayer) { player = value; apply(); },
    request(value: VideoTarget) { target = value; pending = true; apply(); },
    sync: apply,
    retry() { target = { ...target, play: true }; pending = true; apply(); },
    dispose() { player = null; },
  };
}
export const STUDY_VIDEO_SEEK = 'study-video-seek';
export interface StudyVideoSeek { unitId: string; seconds: number; videoId?: string }

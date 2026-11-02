import { describe, expect, it, vi } from 'vitest';
import { createVideoPlayback } from '../lib/study-video-playback';
function player(videoId = 'current1234') {
  return { getVideoData: () => ({ video_id: videoId }), seekTo: vi.fn(), playVideo: vi.fn(), cueVideoById: vi.fn(), loadVideoById: vi.fn() };
}
describe('YouTube timestamp navigation', () => {
  it('applies the latest link clicked before readiness instead of the mount-time position', () => {
    const controller = createVideoPlayback({ seconds: 105, videoId: 'current1234', play: false }), api = player();
    controller.request({ seconds: 264, videoId: 'current1234', play: true });
    controller.request({ seconds: 268, videoId: 'current1234', play: true });
    controller.ready(api);
    expect(api.seekTo).toHaveBeenCalledExactlyOnceWith(268, true);
    expect(api.playVideo).toHaveBeenCalledOnce(); expect(api.cueVideoById).not.toHaveBeenCalled();
  });
  it('seeks and plays the current video on every click, including repeated identical links', () => {
    const api = player(), controller = createVideoPlayback({ seconds: 0, play: false }); controller.ready(api);
    api.seekTo.mockClear();
    for (let i = 0; i < 2; i++) controller.request({ seconds: 264, videoId: 'current1234', play: true });
    expect(api.seekTo).toHaveBeenCalledTimes(2); expect(api.seekTo).toHaveBeenLastCalledWith(264, true);
    expect(api.playVideo).toHaveBeenCalledTimes(2); expect(api.loadVideoById).not.toHaveBeenCalled();
  });
  it('loads and plays the requested playlist video rather than only cueing its thumbnail', () => {
    const api = player(), controller = createVideoPlayback({ seconds: 268, videoId: 'another1234', play: true });
    controller.ready(api); expect(api.loadVideoById).toHaveBeenCalledExactlyOnceWith({ videoId: 'another1234', startSeconds: 268 });
    expect(api.cueVideoById).not.toHaveBeenCalled();
  });
  it('does not start playback when restoring the same video without a timestamp link', () => {
    const api = player(), controller = createVideoPlayback({ seconds: 42, videoId: 'current1234', play: false });
    controller.ready(api); expect(api.cueVideoById).toHaveBeenCalledExactlyOnceWith({ videoId: 'current1234', startSeconds: 42 });
    expect(api.seekTo).not.toHaveBeenCalled(); expect(api.playVideo).not.toHaveBeenCalled();
  });
  it('restores ordinary browsing without autoplay, supports a user retry, and stops after dispose', () => {
    const api = player(), controller = createVideoPlayback({ seconds: 42, videoId: 'another1234', play: false });
    controller.ready(api); expect(api.cueVideoById).toHaveBeenCalledExactlyOnceWith({ videoId: 'another1234', startSeconds: 42 });
    expect(api.playVideo).not.toHaveBeenCalled(); expect(api.loadVideoById).not.toHaveBeenCalled();
    controller.retry(); expect(api.loadVideoById).toHaveBeenCalledOnce();
    controller.dispose(); controller.request({ seconds: 99, play: true }); expect(api.seekTo).not.toHaveBeenCalled();
  });
});

describe('YouTube playlist preservation', () => {
  const ids = ['first123456', 'second12345', 'third123456'];
  function playlistPlayer(initial = 1) {
    let index = initial;
    const api = { ...player(ids[index]), getVideoData: () => ({ video_id: ids[index] }), getPlaylist: () => ids, getPlaylistIndex: () => index,
      cuePlaylist: vi.fn((value: { index: number }) => { index = value.index; }), loadPlaylist: vi.fn((value: { index: number }) => { index = value.index; }) };
    return api;
  }
  it('restores a saved middle video without dropping the playlist or autoplaying', () => {
    const api = playlistPlayer(), controller = createVideoPlayback({ seconds: 42, videoId: ids[1], play: false }, { list: 'PL_example_playlist' });
    controller.ready(api);
    expect(api.cuePlaylist).toHaveBeenCalledExactlyOnceWith({ listType: 'playlist', list: 'PL_example_playlist', index: 1, startSeconds: 42 });
    expect(api.cueVideoById).not.toHaveBeenCalled(); expect(api.playVideo).not.toHaveBeenCalled();
    controller.sync(); expect(api.cuePlaylist).toHaveBeenCalledTimes(1);
  });
  it('seeks a citation in another playlist video and leaves the queue available for previous/next', () => {
    const api = playlistPlayer(), controller = createVideoPlayback({ seconds: 0, videoId: ids[1], play: false }, { list: 'PL_example_playlist' }); controller.ready(api);
    controller.request({ seconds: 98, videoId: ids[2], play: true });
    expect(api.loadPlaylist).toHaveBeenCalledExactlyOnceWith({ listType: 'playlist', list: 'PL_example_playlist', index: 2, startSeconds: 98 });
    expect(api.loadVideoById).not.toHaveBeenCalled();
    controller.request({ seconds: 102, videoId: ids[2], play: true });
    expect(api.seekTo).toHaveBeenLastCalledWith(102, true); expect(api.loadPlaylist).toHaveBeenCalledTimes(1);
  });
  it('waits for asynchronous playlist metadata, then resumes the saved video just once', () => {
    const api = playlistPlayer(0), getPlaylist = vi.spyOn(api, 'getPlaylist').mockReturnValue([]);
    const controller = createVideoPlayback({ seconds: 72, videoId: ids[2], play: false }, { list: 'PL_example_playlist', index: 0 }); controller.ready(api);
    expect(controller.sync()).toBe(false); expect(api.cuePlaylist).toHaveBeenCalledTimes(1); expect(api.cueVideoById).not.toHaveBeenCalled();
    getPlaylist.mockReturnValue(ids); expect(controller.sync()).toBe(true);
    expect(api.cuePlaylist).toHaveBeenLastCalledWith({ listType: 'playlist', list: 'PL_example_playlist', index: 2, startSeconds: 72 });
    controller.sync(); expect(api.cuePlaylist).toHaveBeenCalledTimes(2);
  });
});

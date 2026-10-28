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

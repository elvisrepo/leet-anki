'use client';
import { RecallCreateButton } from '../recall/create';
import { useEffect, useRef, useState } from 'react';
import { youtubeId, youtubePlaylistId } from '@/lib/study';
interface YouTubePlayer { getCurrentTime: () => number; getVideoData: () => { video_id: string }; seekTo: (seconds: number, allowSeekAhead: boolean) => void; cueVideoById: (options: { videoId: string; startSeconds: number }) => void; destroy: () => void }
interface YouTubeApi { Player: new (element: HTMLElement, config: { videoId?: string; playerVars: Record<string, string | number>; events: { onReady: () => void; onStateChange: () => void } }) => YouTubePlayer }
declare global { interface Window { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void } }
let youtubeReady: Promise<void> | null = null;
function loadYouTube() { if (window.YT?.Player) return Promise.resolve(); if (!youtubeReady) youtubeReady = new Promise((resolve, reject) => { const previous = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(); }; const script = document.createElement('script'); script.src = 'https://www.youtube.com/iframe_api'; script.onerror = () => { youtubeReady = null; reject(new Error('Could not load YouTube player')); }; document.head.appendChild(script); }); return youtubeReady; }
export function StudyVideo({ url, seconds, videoId: preferredVideo, onPosition, onCitation, unitId }: { unitId?: string; url: string; seconds: number; videoId?: string; onPosition: (seconds: number, videoId: string) => void; onCitation: (seconds: number, videoId: string) => void }) {
  const host = useRef<HTMLDivElement>(null), latest = useRef({ onPosition, onCitation }), player = useRef<YouTubePlayer | null>(null);
  useEffect(() => { latest.current = { onPosition, onCitation }; }, [onPosition, onCitation]);
  const [error, setError] = useState('');
  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined;
    void loadYouTube().then(() => {
      if (stopped || !host.current) return;
      const element = document.createElement('div'); host.current.replaceChildren(element);
      const videoId = youtubeId(url), playlist = youtubePlaylistId(url);
      const current = new window.YT!.Player(element, { ...(videoId ? { videoId } : {}), playerVars: { origin: location.origin, ...(playlist ? { listType: 'playlist', list: playlist } : {}), start: Math.floor(seconds), rel: 0 }, events: { onReady: () => { if (preferredVideo) current.cueVideoById({ videoId: preferredVideo, startSeconds: seconds }); timer = setInterval(() => { try { latest.current.onPosition(Math.floor(current.getCurrentTime()), current.getVideoData().video_id); } catch {} }, 5000); }, onStateChange: () => { try { latest.current.onPosition(Math.floor(current.getCurrentTime()), current.getVideoData().video_id); } catch {} } } }); player.current = current;
    }).catch((failure) => setError(String(failure)));
    return () => { stopped = true; if (timer) clearInterval(timer); try { if (player.current) latest.current.onPosition(Math.floor(player.current.getCurrentTime()), player.current.getVideoData().video_id); player.current?.destroy(); } catch {} player.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(() => { try { if (preferredVideo) player.current?.cueVideoById({ videoId: preferredVideo, startSeconds: seconds }); else player.current?.seekTo(seconds, true); } catch {} }, [seconds, preferredVideo]);
  return <div className="space-y-3"><div ref={host} className="aspect-video w-full overflow-hidden rounded-lg bg-black [&_iframe]:h-full [&_iframe]:w-full" />{error && <p role="alert" className="text-xs text-rose-300">{error}</p>}<div className="flex flex-wrap items-center justify-between gap-2"><a href={url} target="_blank" rel="noreferrer" className="text-xs text-accent">Open on YouTube ↗</a><div className="flex flex-wrap gap-2">{unitId && <RecallCreateButton source={{ studyUnitId: unitId }} prepareSource={() => { if (!player.current) throw new Error('Wait for the video to load.'); return { studyUnitId: unitId, seconds: Math.floor(player.current.getCurrentTime()), videoId: player.current.getVideoData().video_id }; }} label="Recall this moment" />}<button type="button" onClick={() => { if (player.current) latest.current.onCitation(Math.floor(player.current.getCurrentTime()), player.current.getVideoData().video_id); }} className="rounded-lg bg-accent/15 px-3 py-2 text-xs text-accent">Note this moment</button></div></div><p className="text-xs leading-relaxed text-muted">Add individual videos as lessons for chapter-specific notes and playback positions.</p></div>;
}

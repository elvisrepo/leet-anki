'use client';
import { createVideoPlayback, STUDY_VIDEO_SEEK, type StudyVideoSeek, type VideoPlaybackPlayer } from '@/lib/study-video-playback';
import { RecallCreateButton } from '../recall/create';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { youtubeId, youtubePlaylistId } from '@/lib/study';
import { videoTime, type StudyVideoMoment, type StudyVideoMarker } from '@/lib/study-notebook';
import s from './video-workspace.module.css';
import { SourceControls } from './source-focus';
interface YouTubePlayer extends VideoPlaybackPlayer { getDuration: () => number; getPlaybackRate: () => number; setPlaybackRate: (rate: number) => void; getAvailablePlaybackRates: () => number[]; getCurrentTime: () => number; getVideoData: () => { video_id: string }; seekTo: (seconds: number, allowSeekAhead: boolean) => void; cueVideoById: (options: { videoId: string; startSeconds: number }) => void; nextVideo: () => void; previousVideo: () => void; destroy: () => void }
interface YouTubeApi { Player: new (element: HTMLElement, config: { videoId?: string; playerVars: Record<string, string | number>; events: { onReady: () => void; onStateChange: () => void; onAutoplayBlocked: () => void; onError: (event: { data: number }) => void } }) => YouTubePlayer }
declare global { interface Window { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void } }
let youtubeReady: Promise<void> | null = null;
function loadYouTube() { if (window.YT?.Player) return Promise.resolve(); if (!youtubeReady) youtubeReady = new Promise((resolve, reject) => { const previous = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(); }; const script = document.createElement('script'); script.src = 'https://www.youtube.com/iframe_api'; script.onerror = () => { youtubeReady = null; reject(new Error('Could not load YouTube player')); }; document.head.appendChild(script); }); return youtubeReady; }
function SkipIcon({ forward = false }: { forward?: boolean }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" transform={forward ? 'translate(24 0) scale(-1 1)' : undefined} /><text x="8" y="15" fontSize="7" fill="currentColor">10</text></svg>;
}
export interface StudyVideoHandle { moment: () => StudyVideoMoment | null }
export const StudyVideo = forwardRef<StudyVideoHandle, { unitId?: string; autoPlay?: boolean; url: string; seconds: number; videoId?: string; onPosition: (seconds: number, videoId: string) => void; onCitation: (seconds: number, videoId: string) => void; workspace?: boolean; onMoment?: (moment: StudyVideoMoment) => void; onBlock?: (moment: StudyVideoMoment) => void; markers?: StudyVideoMarker[]; fitHeight?: boolean; onMarker?: (href: string) => void }>(function StudyVideo({ url, seconds, videoId: preferredVideo, onPosition, onCitation, unitId, autoPlay = false, workspace = false, onMoment, onBlock, markers = [], onMarker, fitHeight = false }, ref) {
  const host = useRef<HTMLDivElement>(null), latest = useRef({ onPosition, onCitation, onMoment }), player = useRef<YouTubePlayer | null>(null), ready = useRef(false);
  useEffect(() => { latest.current = { onPosition, onCitation, onMoment }; }, [onPosition, onCitation, onMoment]);
  const [error, setError] = useState(''), [blocked, setBlocked] = useState(false);
  const [moment, setMoment] = useState<StudyVideoMoment | null>(null), [rates, setRates] = useState([1]), [rate, setRate] = useState(1);
  const controlsRef = useRef<HTMLDivElement>(null);
  const [playlistPosition, setPlaylistPosition] = useState({ index: -1, total: 0 });
  const [fitWidth, setFitWidth] = useState<number | null>(null);
  useEffect(() => {
    if (!fitHeight || !controlsRef.current || !host.current) return;
    const root = controlsRef.current, video = host.current;
    let frame = 0;
    const measure = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      const inner = video.parentElement; if (!inner) return;
      const style = getComputedStyle(root), padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const otherHeight = inner.offsetHeight - video.offsetHeight;
      const width = Math.max(100, Math.min(inner.clientWidth, Math.max(64, root.clientHeight - padding - otherHeight) * 16 / 9));
      setFitWidth(before => before !== null && Math.abs(before-width) < 1 ? before : width);
    }); };
    const observer = new ResizeObserver(measure); observer.observe(root);
    for (const child of video.parentElement?.children ?? []) if (child !== video) observer.observe(child);
    measure(); return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [fitHeight, error, blocked]);
  const readMoment = (): StudyVideoMoment | null => {
    try { if (!ready.current || !player.current) return null; const videos = player.current.getPlaylist?.() ?? [], playlistIndex = player.current.getPlaylistIndex?.() ?? -1; setPlaylistPosition(before => before.index === playlistIndex && before.total === videos.length ? before : { index: playlistIndex, total: videos.length }); const seconds = Math.floor(player.current.getCurrentTime()), videoId = player.current.getVideoData().video_id, duration = player.current.getDuration(); return Number.isFinite(seconds) && seconds >= 0 && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? { seconds, videoId, duration: Number.isFinite(duration) ? Math.max(0, duration) : 0 } : null; } catch { return null; }
  };
  useImperativeHandle(ref, () => ({ moment: readMoment }));
  const playback = useRef<ReturnType<typeof createVideoPlayback> | null>(null);
  useEffect(() => {
    const playlist = youtubePlaylistId(url), videoId = youtubeId(url);
    const rawIndex = Number(new URL(url).searchParams.get('index')), index = Number.isInteger(rawIndex) && rawIndex > 0 ? rawIndex - 1 : 0;
    const controller = createVideoPlayback({ seconds, videoId: preferredVideo || videoId || undefined, play: autoPlay }, playlist ? { list: playlist, index } : undefined); playback.current = controller;
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined, positionTick = 0;
    void loadYouTube().then(() => {
      if (stopped || !host.current) return;
      const element = document.createElement('div'); host.current.replaceChildren(element);
      const current = new window.YT!.Player(element, { ...(videoId ? { videoId } : {}), playerVars: { origin: location.origin, ...(playlist ? { listType: 'playlist', list: playlist, index } : {}), start: Math.floor(seconds), rel: 0 }, events: { onReady: () => { if (stopped) return; ready.current = true; controller.ready(current); setRates(current.getAvailablePlaybackRates?.() || [1]); timer = setInterval(() => { if (!controller.sync()) return; const value = readMoment(); if (value) { setMoment(value); latest.current.onMoment?.(value); setRate(current.getPlaybackRate()); if (++positionTick % 5 === 0) latest.current.onPosition(value.seconds, value.videoId); } }, 1000); }, onError: event => { if (!stopped) setError(`YouTube could not play this video (error ${event.data}). You can open it on YouTube below.`); }, onAutoplayBlocked: () => { if (!stopped) setBlocked(true); }, onStateChange: () => { if (stopped || !controller.sync()) return; try { const value = readMoment(); if (value) { setMoment(value); latest.current.onMoment?.(value); latest.current.onPosition(value.seconds, value.videoId); } } catch {} } } }); player.current = current;
    }).catch((failure) => { if (!stopped) setError(String(failure)); });
    return () => { stopped = true; controller.dispose(); ready.current = false; if (timer) clearInterval(timer); try { if (player.current) latest.current.onPosition(Math.floor(player.current.getCurrentTime()), player.current.getVideoData().video_id); player.current?.destroy(); } catch {} player.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(() => { if (autoPlay) playback.current?.request({ seconds, videoId: preferredVideo, play: true }); }, [seconds, preferredVideo, autoPlay]);
  useEffect(() => {
    const seek = (event: Event) => {
      const request = event as CustomEvent<StudyVideoSeek>;
      if (!unitId || request.detail.unitId !== unitId || !playback.current) return;
      request.preventDefault(); setBlocked(false);
      playback.current.request({ seconds: request.detail.seconds, videoId: request.detail.videoId, play: true });
    };
    window.addEventListener(STUDY_VIDEO_SEEK, seek); return () => window.removeEventListener(STUDY_VIDEO_SEEK, seek);
  }, [unitId]);
  const stamp = () => { const value = readMoment(); if (!value) throw new Error('Wait for the video to load, then try again.'); return { studyUnitId: unitId!, seconds: value.seconds, videoId: value.videoId }; };
  const seek = (seconds: number) => { const value = readMoment(); if (!value) return; playback.current?.request({ seconds: Math.max(0, Math.min(value.duration || seconds, seconds)), videoId: value.videoId, play: true }); };
  const note = () => { const value = readMoment(); if (value) latest.current.onCitation(value.seconds, value.videoId); };
  const moveInPlaylist = (direction: 'previous' | 'next') => { if (!ready.current || !player.current) return; const value = readMoment(); if (value) latest.current.onPosition(value.seconds, value.videoId); setError(''); setBlocked(false); if (direction === 'next') player.current.nextVideo(); else player.current.previousVideo(); };
  const activeMarkers = markers.filter(marker => moment && (!marker.videoId || marker.videoId === moment.videoId));
  return <div data-fit-pane={fitHeight ? 'true' : undefined} ref={controlsRef} className={workspace ? s.source : 'space-y-3'} tabIndex={workspace ? 0 : undefined} aria-label="Video player and capture controls" onKeyDown={event => {
    if (!workspace || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat || event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input,textarea,select,button'))) return;
    const key = event.key.toLowerCase(); if (!['n', 'b', 'c'].includes(key)) return; event.preventDefault();
    if (key === 'n') note(); else if (key === 'b') { const value = readMoment(); if (value) onBlock?.(value); } else controlsRef.current?.querySelector<HTMLButtonElement>('[data-recall-ui] button')?.click();
  }}><div className={workspace ? s.inner : undefined}>
    <div ref={host} style={fitHeight && fitWidth !== null ? { maxWidth: fitWidth, alignSelf: 'center', flexShrink: 0 } : undefined} className="aspect-video w-full overflow-hidden rounded-xl border border-panel-border bg-black [&_iframe]:h-full [&_iframe]:w-full" />
    {blocked && <button type="button" className="rounded-lg bg-accent px-3 py-2 text-xs text-white" onClick={() => { setBlocked(false); playback.current?.retry(); }}>Play from saved timestamp</button>}
    {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
    <SourceControls className={s.chrome}>
    {youtubePlaylistId(url) && <div className={s.playlist} aria-label="Playlist navigation"><button type="button" aria-label="Previous video in playlist" disabled={playlistPosition.index <= 0} onClick={() => moveInPlaylist('previous')}>‹ Previous video</button><span>{playlistPosition.total ? `${playlistPosition.index + 1} / ${playlistPosition.total}` : 'Loading playlist…'}</span><button type="button" aria-label="Next video in playlist" disabled={playlistPosition.index < 0 || playlistPosition.index >= playlistPosition.total - 1} onClick={() => moveInPlaylist('next')}>Next video ›</button></div>}
    {workspace && <div className={s.transport}>
      <button aria-label="Back 10 seconds" disabled={!moment} onClick={() => seek((readMoment()?.seconds ?? 0) - 10)}><SkipIcon /></button><button aria-label="Forward 10 seconds" disabled={!moment} onClick={() => seek((readMoment()?.seconds ?? 0) + 10)}><SkipIcon forward /></button>
      <span className={s.time}>{videoTime(moment?.seconds ?? seconds)}{moment?.duration ? ` / ${videoTime(moment.duration)}` : ''}</span>
      <div className={s.timeline}><input aria-label="Video position" type="range" min={0} max={moment?.duration || 1} step={1} value={Math.min(moment?.seconds ?? 0, moment?.duration || 1)} disabled={!moment?.duration} onChange={event => seek(Number(event.target.value))} />{moment?.duration ? activeMarkers.map(marker => <button key={marker.id} className={s.marker} style={{ left: `${Math.min(100, marker.seconds / moment.duration * 100)}%` }} aria-label={`Marker at ${videoTime(marker.seconds)}: ${marker.label}`} title={`${videoTime(marker.seconds)} · ${marker.label}`} onClick={() => onMarker?.(marker.href)} />) : null}</div>
      <select aria-label="Playback speed" disabled={!moment} value={rates.includes(rate) ? rate : 1} onChange={event => { player.current?.setPlaybackRate(Number(event.target.value)); setRate(Number(event.target.value)); }}>{rates.map(value => <option key={value} value={value}>{value}×</option>)}</select>
    </div>}
    <div className={workspace ? s.capture : 'flex flex-wrap items-center justify-between gap-2'}>
      {!workspace && <a href={url} target="_blank" rel="noreferrer" className="text-xs text-accent">Open on YouTube ↗</a>}
      <button type="button" disabled={!moment && workspace} onClick={note} className={workspace ? s.captureButton : 'rounded-lg bg-accent/15 px-3 py-2 text-xs text-accent'}>{workspace ? `Note at ${videoTime(moment?.seconds ?? seconds)}` : 'Note this moment'}{workspace && <kbd>N</kbd>}</button>
      {workspace && <button className={s.captureButton} disabled={!moment} onClick={() => { const value = readMoment(); if (value) onBlock?.(value); }}>Block <kbd>B</kbd></button>}
      {unitId && <RecallCreateButton source={{ studyUnitId: unitId }} prepareSource={stamp} label={workspace ? 'Card' : 'Recall this moment'} />}
      {workspace && <span className={s.hint}>Saved items are stamped with the time you are at.</span>}
    </div>
    {workspace ? <a href={url} target="_blank" rel="noreferrer" className={s.external}>Open on YouTube ↗</a> : <p className="text-xs leading-relaxed text-muted">Add individual videos as lessons for chapter-specific notes and playback positions.</p>}
    </SourceControls>
  </div></div>;
});

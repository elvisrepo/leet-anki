export const PARK_STUDY_PANES = 'study-park-panes';
export function pausePaneMedia(host: HTMLElement | null) {
  host?.querySelectorAll('video,audio').forEach(node => (node as HTMLMediaElement).pause());
  host?.querySelectorAll('iframe').forEach(frame => { try { const url = new URL(frame.src); if (/(^|\.)(youtube\.com|youtube-nocookie\.com)$/.test(url.hostname)) frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), url.origin); } catch {} });
}
export function movePaneHost(node: HTMLElement, target: HTMLElement) {
  if (node.parentElement === target) return;
  const active = document.activeElement instanceof HTMLElement && node.contains(document.activeElement) ? document.activeElement : null;
  const atomic = target as HTMLElement & { moveBefore?: (node: Node, before: Node | null) => void };
  if (atomic.moveBefore && node.isConnected === target.isConnected) atomic.moveBefore(node, null);
  else { target.appendChild(node); active?.focus({ preventScroll: true }); }
}
/** Park editors before the docking library removes its slot elements. */
export function parkStudyPanes(id?: string, pause = false) { window.dispatchEvent(new CustomEvent(PARK_STUDY_PANES, { detail: { id, pause } })); }

/** Viewer children can override inherited visibility; display:none also contains their overlays. */
export function setPaneVisibility(node: HTMLElement | null, visible: boolean, display = '') {
  if (!node) return;
  node.inert = !visible;
  node.style.display = visible ? display : 'none';
}

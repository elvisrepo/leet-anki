import { webUrl } from './policy.mjs';

export const ZOOM_FACTORS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export function zoomOrigin(url) { const safe = webUrl(url); return safe ? new URL(safe).origin : null; }
export function nextZoom(current, direction) {
  if (direction === 'reset') return 1;
  if (direction === 'in') return ZOOM_FACTORS.find(value => value > current + 0.001) ?? 2;
  if (direction === 'out') return [...ZOOM_FACTORS].reverse().find(value => value < current - 0.001) ?? 0.5;
  throw new Error('Unknown zoom action.');
}

/** Only user changes are stored. Visiting a site does not add a history entry. */
export function siteZoom(store, views, changed) {
  const factor = url => store.state().siteZoom[zoomOrigin(url)] ?? 1;
  const apply = contents => {
    if (!contents || contents.isDestroyed()) return;
    try { const target = factor(contents.getURL()); if (Math.abs(contents.getZoomFactor() - target) > 0.001) contents.setZoomFactor(target); }
    catch { /* A finishing navigation retries after its renderer is ready. */ }
  };
  return {
    factor, apply,
    async change(url, action) {
      const origin = zoomOrigin(url); if (!origin) throw new Error('Zoom is available for HTTP(S) browser pages.');
      await store.change(value => {
        const target = typeof action === 'number' ? action : nextZoom(value.siteZoom[origin] ?? 1, action);
        if (!Number.isFinite(target) || target < 0.5 || target > 2) throw new Error('Choose a zoom between 50% and 200%.');
        if (target === 1) delete value.siteZoom[origin]; else value.siteZoom[origin] = target;
        if (Object.keys(value.siteZoom).length > 200) throw new Error('Zoom is saved for 200 sites. Reset an unused site to 100% before adding another.');
        return value;
      });
      for (const contents of views()) if (!contents.isDestroyed() && zoomOrigin(contents.getURL()) === origin) apply(contents);
      changed();
    },
  };
}

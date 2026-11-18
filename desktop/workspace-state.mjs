import { webUrl, MAX_TABS, DEFAULT_BROWSER_URL } from './policy.mjs';
import { ZOOM_FACTORS } from './site-zoom.mjs';

/** Stable partition: pinning changes the strip without recreating browser views. */
export function orderedBrowserTabs(tabs) {
  return [...tabs].sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true));
}

/** Store a relative app location so changing the local port does not lose it. */
export function appLocation(value, origin = 'http://localhost:3000') {
  if (typeof value !== 'string' || value.length > 8192 || /[\x00-\x20\\]/.test(value)) return null;
  if (value.startsWith('//')) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.username || url.password) return null;
    // Only app pages: never restore an API, authentication action or remote URL.
    if (!/^\/(?:$|(?:board|focus|docs|notes|study|journal|cards|problems|review|analytics|settings|system-design|behavioral)(?:\/|$))/.test(url.pathname)) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return null; }
}

function rectangle(value) {
  if (!value || !['x', 'y', 'width', 'height'].every((key) => Number.isSafeInteger(value[key]) && Math.abs(value[key]) <= 100_000)) return null;
  return value.width > 0 && value.height > 0 ? { x: value.x, y: value.y, width: value.width, height: value.height } : null;
}

export function restoreWorkspace(value) {
  const saved = value && typeof value === 'object' ? value : {};
  const visible = saved.visible !== false;
  const entries = Array.isArray(saved.tabs)
    ? saved.tabs.slice(0, MAX_TABS).map((url, index) => ({ url: webUrl(url), index, pinned: Array.isArray(saved.pinnedTabs) && saved.pinnedTabs[index] === true })).filter((tab) => tab.url)
    : [{ url: DEFAULT_BROWSER_URL, index: 0, pinned: false }];
  if (visible && !entries.length) entries.push({ url: DEFAULT_BROWSER_URL, index: 0, pinned: false });
  const ordered = orderedBrowserTabs(entries);
  return {
    version: 1, visible,
    appZoom: ZOOM_FACTORS.includes(saved.appZoom) ? saved.appZoom : 1,
    ratio: typeof saved.ratio === 'number' && Number.isFinite(saved.ratio) ? Math.max(0.25, Math.min(0.65, saved.ratio)) : 0.42,
    appPath: appLocation(saved.appPath) || '/',
    tabs: ordered.map((tab) => tab.url),
    pinnedTabs: ordered.map((tab) => tab.pinned),
    activeTab: Math.max(0, ordered.findIndex((tab) => tab.index === saved.activeTab)),
    bounds: rectangle(saved.bounds), maximized: saved.maximized === true,
  };
}

/** Keep a restored window visible after a monitor is removed or resized. */
export function fitWindow(bounds, areas) {
  const screens = areas.map(rectangle).filter(Boolean);
  const primary = screens[0] || { x: 0, y: 0, width: 1600, height: 1000 };
  const saved = rectangle(bounds);
  const overlap = (area) => saved ? Math.max(0, Math.min(saved.x + saved.width, area.x + area.width) - Math.max(saved.x, area.x)) * Math.max(0, Math.min(saved.y + saved.height, area.y + area.height) - Math.max(saved.y, area.y)) : 0;
  const area = screens.reduce((best, screen) => overlap(screen) > overlap(best) ? screen : best, primary);
  const width = Math.min(area.width, Math.max(900, saved?.width || 1600));
  const height = Math.min(area.height, Math.max(600, saved?.height || 1000));
  const onscreen = saved && overlap(area) > 0;
  return {
    width, height,
    x: onscreen ? Math.max(area.x, Math.min(area.x + area.width - width, saved.x)) : area.x + Math.round((area.width - width) / 2),
    y: onscreen ? Math.max(area.y, Math.min(area.y + area.height - height, saved.y)) : area.y + Math.round((area.height - height) / 2),
    minWidth: Math.min(900, area.width), minHeight: Math.min(600, area.height),
  };
}

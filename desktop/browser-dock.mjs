import { BROWSER_BAR } from './policy.mjs';
/** Renderer coordinates are CSS pixels relative to the app surface. Clamp before native placement. */
export function browserDockLayout(value, app, zoom = 1, findOpen = false) {
  if (!value || !['x', 'y', 'width', 'height'].every(key => typeof value[key] === 'number' && Number.isFinite(value[key])) || !Number.isFinite(zoom) || zoom <= 0) return null;
  const x = Math.max(0, Math.min(app.width, Math.round(value.x * zoom)));
  const y = Math.max(0, Math.min(app.height, Math.round(value.y * zoom)));
  const right = Math.max(x, Math.min(app.width, Math.round((value.x + Math.max(0, value.width)) * zoom)));
  const bottom = Math.max(y, Math.min(app.height, Math.round((value.y + Math.max(0, value.height)) * zoom)));
  const width = right - x, height = bottom - y, toolbarHeight = Math.min(height, BROWSER_BAR + (findOpen ? 40 : 0));
  if (width < 1 || height < 1) return null;
  return { controls: { x: app.x + x, y: app.y + y, width, height: toolbarHeight }, browser: { x: app.x + x, y: app.y + y + toolbarHeight, width, height: height - toolbarHeight } };
}

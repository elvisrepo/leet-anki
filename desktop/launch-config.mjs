import path from 'node:path';

export const PRODUCTION_URL = 'http://localhost:3210';
export const DESKTOP_ID = 'leetanki.desktop';
export function validBuild(value) {
  return typeof value === 'string' && /^release-\d+-[a-f0-9]{8}$/.test(value);
}
/** @param {unknown} value @param {string | undefined} [build] */
export function matchesHost(value, build) {
  if (!value || typeof value !== 'object' || !('app' in value)) return false;
  return value.app === 'leetanki-desktop-host' && (!build || ('mode' in value && value.mode === 'production' && 'build' in value && value.build === build));
}
// Desktop Entry escaping is not shell escaping. Exec is parsed directly by the desktop.
export function execArgument(value) {
  if (/[\r\n\0]/.test(value)) throw new Error('Launcher paths cannot contain line breaks or NUL.');
  return `"${value.replace(/([\\"`$])/g, '\\$1').replace(/%/g, '%%').replace(/\\/g, '\\\\')}"`;
}
export function entryValue(value) {
  if (/[\r\n\0]/.test(value)) throw new Error('Launcher paths cannot contain line breaks or NUL.');
  return value.replace(/\\/g, '\\\\').replace(/ /g, '\\s');
}
export function desktopEntry(root, node, icon) {
  if (![root, node, icon].every(path.isAbsolute)) throw new Error('Launcher paths must be absolute.');
  return `[Desktop Entry]\nVersion=1.0\nType=Application\nName=LeetAnki\nComment=Your coding and study workspace\nExec=${execArgument(node)} ${execArgument(path.join(root, 'scripts/launch-desktop.mjs'))}\nPath=${entryValue(root)}\nIcon=${entryValue(icon)}\nTerminal=false\nCategories=Education;\nStartupNotify=false\nStartupWMClass=LeetAnki Desktop\n`;
}

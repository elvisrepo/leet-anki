import { homedir } from 'node:os';
import path from 'node:path';
export function desktopProfile() {
  if (process.env.LEETANKI_DESKTOP_PROFILE) return path.resolve(process.env.LEETANKI_DESKTOP_PROFILE);
  const base = process.platform === 'darwin' ? path.join(homedir(), 'Library/Application Support')
    : process.platform === 'win32' ? process.env.APPDATA || path.join(homedir(), 'AppData/Roaming')
    : process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config');
  return path.join(base, 'LeetAnki Desktop');
}

import { spawn } from 'node:child_process';
import { mkdir, writeFile, copyFile, chmod, access } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { desktopEntry, DESKTOP_ID } from '../desktop/launch-config.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = ''; child.stdout.on('data', (data) => { output += data; });
    child.once('error', () => resolve({ code: 1, output })); child.once('exit', (code) => resolve({ code, output: output.trim() }));
  });
}
if (process.platform !== 'linux') throw new Error('The application-menu installer currently supports Linux.');
if (!process.argv.includes('--skip-build')) {
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/build-desktop.mjs'], { stdio: 'inherit' });
    child.once('error', reject); child.once('exit', resolve);
  });
  if (code !== 0) process.exit(1);
}
await access('.desktop-builds/current.json');
const dataHome = process.env.XDG_DATA_HOME || path.join(homedir(), '.local/share');
const icon = path.join(dataHome, 'icons/hicolor/256x256/apps/leetanki.png');
const entry = desktopEntry(root, process.execPath, icon);
// Stage reviewable artifacts before touching the user's desktop configuration.
await mkdir('.desktop-builds/launcher', { recursive: true });
await writeFile(`.desktop-builds/launcher/${DESKTOP_ID}`, entry);
await sharp('desktop/assets/leetanki.svg').png().toFile('.desktop-builds/launcher/leetanki.png');
if (process.argv.includes('--stage-only')) {
  console.log('Launcher staged in .desktop-builds/launcher.');
  process.exit(0);
}
await mkdir(path.dirname(icon), { recursive: true });
await copyFile('.desktop-builds/launcher/leetanki.png', icon);
const applications = path.join(dataHome, 'applications');
await mkdir(applications, { recursive: true });
await writeFile(path.join(applications, DESKTOP_ID), entry, { mode: 0o755 });
const desktop = await run('xdg-user-dir', ['DESKTOP']);
if (desktop.code === 0 && path.isAbsolute(desktop.output) && desktop.output !== homedir()) {
  await mkdir(desktop.output, { recursive: true });
  const shortcut = path.join(desktop.output, DESKTOP_ID);
  await writeFile(shortcut, entry); await chmod(shortcut, 0o755);
  // GNOME may still require its own Allow Launching action; failure here is harmless.
  await run('gio', ['set', shortcut, 'metadata::trusted', 'true']);
  console.log(`Desktop shortcut: ${shortcut}`);
}
await run('update-desktop-database', [applications]);
console.log(`Application-menu entry: ${path.join(applications, DESKTOP_ID)}\nLaunch LeetAnki from your applications menu. If GNOME asks, right-click the desktop shortcut and choose Allow Launching.`);

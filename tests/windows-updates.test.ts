import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { windowsUpdates } from '../desktop/windows-updates.mjs';

function fixture() {
  const engine = Object.assign(new EventEmitter(), {
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
  });
  const requestRestart = vi.fn();
  const log = vi.fn();
  const updates = windowsUpdates({ engine, onChange: vi.fn(), requestRestart, log });
  return { engine, requestRestart, updates, log };
}

it('waits for explicit download and normal workspace shutdown before installing', async () => {
  const { engine, requestRestart, updates } = fixture();
  engine.checkForUpdates.mockImplementation(async () => {
    engine.emit('update-available', { version: '0.2.0', releaseNotes: 'PDF improvements' });
    return { version: '0.2.0' };
  });
  engine.downloadUpdate.mockImplementation(async () => {
    engine.emit('download-progress', { percent: 57.2 });
    engine.emit('update-downloaded');
  });
  await updates.run('check');
  expect(updates.state()).toMatchObject({ status: 'available', version: '0.2.0', notes: 'PDF improvements' });
  expect(engine).toMatchObject({ autoDownload: false, autoInstallOnAppQuit: false, allowDowngrade: false });
  await updates.run('install');
  expect(requestRestart).not.toHaveBeenCalled();
  expect(engine.downloadUpdate).not.toHaveBeenCalled();
  await updates.run('download');
  expect(updates.state().status).toBe('ready');
  await updates.run('install');
  expect(requestRestart).toHaveBeenCalledOnce();
  expect(engine.quitAndInstall).not.toHaveBeenCalled();
  updates.install();
  expect(engine.quitAndInstall).toHaveBeenCalledWith(true, true);
});

it('allows another check after a download error without offering to restart', async () => {
  const { engine, requestRestart, updates, log } = fixture();
  engine.checkForUpdates.mockImplementationOnce(async () => {
    engine.emit('update-available', { version: '0.2.0' });
    return { version: '0.2.0' };
  });
  engine.downloadUpdate.mockRejectedValueOnce(new Error('Network unavailable'));
  await updates.run('check');
  await updates.run('download');
  expect(updates.state().status).toBe('failed');
  expect(log).toHaveBeenCalledWith(expect.stringContaining('Network unavailable'));
  await updates.run('install');
  expect(requestRestart).not.toHaveBeenCalled();
  await updates.run('check');
  expect(updates.state().status).toBe('current');
});

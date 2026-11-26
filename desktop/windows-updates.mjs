export function windowsUpdates({ engine, onChange, requestRestart, log }) {
  let status = engine ? 'idle' : 'disabled';
  let version = null, percent = 0, notes = '';
  const state = () => ({ packaged: true, busy: false, status, version, percent, notes });
  function publish(next) { status = next; onChange(); }
  function failed(error) {
    log(`[Updater] ${error.message}\n`);
    publish('failed');
  }
  if (engine) {
    engine.autoDownload = false;
    engine.autoInstallOnAppQuit = false;
    engine.allowPrerelease = false;
    engine.allowDowngrade = false;
    engine.disableWebInstaller = true;
    engine.on('error', failed);
    engine.on('update-available', info => {
      version = info.version;
      // Release notes are displayed as text in the native maintenance window.
      notes = typeof info.releaseNotes === 'string' ? info.releaseNotes.slice(0, 3000) : '';
      publish('available');
    });
    engine.on('update-not-available', () => publish('current'));
    engine.on('download-progress', value => {
      if (!Number.isFinite(value.percent)) return;
      percent = Math.max(0, Math.min(100, Math.round(value.percent)));
      onChange();
    });
    engine.on('update-downloaded', () => publish('ready'));
  }
  return {
    state,
    install: () => engine.quitAndInstall(true, true),
    async run(action) {
      if (engine && action === 'check' && ['idle', 'available', 'current', 'failed'].includes(status)) {
        version = null; notes = ''; publish('checking');
        try {
          if (!await engine.checkForUpdates() && status === 'checking') publish('current');
        } catch (error) { if (status !== 'failed') failed(error); }
      } else if (engine && action === 'download' && status === 'available') {
        percent = 0; publish('downloading');
        try { await engine.downloadUpdate(); }
        catch (error) { if (status !== 'failed') failed(error); }
      } else if (engine && action === 'install' && status === 'ready') requestRestart();
      return state();
    },
  };
}

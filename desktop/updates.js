const $ = (id) => document.getElementById(id);
let loading = false, repeat = false;
let initializedView = false, healthBusy = false, healthLoaded = false;
function showHealth(visible) {
  $('health-panel').hidden = !visible; $('updates-panel').hidden = visible;
  $('updates-footer').hidden = visible || !$('windows-updates').hidden;
  $('health-tab').setAttribute('aria-pressed', String(visible)); $('updates-tab').setAttribute('aria-pressed', String(!visible));
  if (visible && !healthLoaded) void checkHealth();
}
async function checkHealth() {
  if (healthBusy) return;
  healthBusy = true; $('health-check').disabled = true; $('health-check').textContent = 'Checking…'; $('health-message').textContent = '';
  try {
    const report = await window.maintenance.health();
    const checks = [['Database', report.database], ['AI review worker', report.workers.ai], ['Daily-journal worker', report.workers.journal], ...report.storage.map((item) => [item.label, item]), ['Production build', report.build]];
    $('health-results').replaceChildren();
    for (const [label, check] of checks) {
      const row = document.createElement('div'), title = document.createElement('h3'), badge = document.createElement('span');
      row.className = 'health-row'; title.textContent = label;
      badge.className = `health-badge ${check.status}`; badge.textContent = ({ ok: 'Healthy', warning: 'Attention', error: 'Problem', unknown: 'Unknown' })[check.status]; title.append(badge); row.append(title);
      const describe = (text) => { const p = document.createElement('p'); p.textContent = text; row.append(p); };
      describe(check.message);
      if (check.lastSuccessAt) describe(`Last successful check: ${new Date(check.lastSuccessAt).toLocaleString()}`);
      if (check.freeBytes !== null && check.freeBytes !== undefined) describe(`${(check.freeBytes / 1024 ** 3).toFixed(1)} GB free of ${(check.totalBytes / 1024 ** 3).toFixed(1)} GB`);
      if (check.path) describe(check.path);
      if (label === 'Production build') { describe(`Running: ${check.running || 'Development'}`); describe(`Selected: ${check.selected || 'None'}`); }
      $('health-results').append(row);
    }
    $('health-time').textContent = `Checked ${new Date(report.checkedAt).toLocaleTimeString()}. Shared folders may use the same disk. Gemini connectivity is not tested.`;
    healthLoaded = true;
  } catch (error) { $('health-message').textContent = error.message; }
  finally { healthBusy = false; $('health-check').disabled = false; $('health-check').textContent = 'Check again'; }
}
async function refresh() {
  if (loading) { repeat = true; return; }
  loading = true;
  try {
    const state = await window.maintenance.state();
    $('open-log').disabled = !state.logAvailable; $('log-note').hidden = state.logAvailable;
    $('open-log').title = state.logAvailable ? 'Open the local desktop launch log' : 'Launch from the desktop icon to capture a diagnostic log';
    if (!initializedView) { initializedView = true; showHealth(state.focusHealth); }
    $('versions').replaceChildren();
    for (const [label, value] of [['App version', state.appVersion], ['Electron', state.electron], ['Chromium', state.chromium], ['Desktop Node', state.node], ['Platform', state.platform], ['Running build', state.runningBuild || 'Development / untracked host']]) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = label; description.textContent = value; $('versions').append(term, description);
    }
    $('windows-updates').hidden = !state.packaged;
    $('source-updates').hidden = Boolean(state.packaged);
    $('updates-footer').hidden = Boolean(state.packaged) || !$('health-panel').hidden;
    if (state.packaged) {
      const labels = {
        disabled: 'This build has no update feed. Download a newer installer when available.',
        idle: 'Ready to check for updates.',
        checking: 'Checking for updates…',
        current: 'LeetAnki is up to date.',
        available: `LeetAnki ${state.version} is available.`,
        downloading: `Downloading LeetAnki ${state.version} · ${state.percent}%`,
        ready: `LeetAnki ${state.version} is ready. Restart when you’ve finished working.`,
        failed: 'The update could not be checked or downloaded. Try again or open the log from Health check.',
      };
      $('windows-status').textContent = labels[state.status];
      $('windows-check').disabled = ['disabled', 'checking', 'downloading', 'ready'].includes(state.status);
      $('windows-download').hidden = state.status !== 'available';
      $('windows-install').hidden = state.status !== 'ready';
      $('windows-progress').hidden = state.status !== 'downloading';
      $('windows-progress').value = state.percent;
      $('windows-notes').hidden = !state.notes;
      $('windows-notes').textContent = state.notes;
      return;
    }
    $('release').textContent = state.current ? `Selected: ${state.current.build} · ${state.current.createdAt || 'Date unavailable'}${state.current.revision ? ` · source ${state.current.revision} (includes local changes)` : ''}` : 'No complete production release is selected.';
    $('previous').textContent = state.previous ? `Previous: ${state.previous.build}` : 'No previous release yet. A successful update will retain the current release.';
    $('pending').textContent = state.current && state.runningBuild !== state.current.build ? 'The selected release will load after you close and reopen LeetAnki.' : '';
    $('build').disabled = state.busy || !state.supported;
    $('rollback').disabled = state.busy || !state.previous || !state.supported;
    $('cancel').hidden = !state.busy;
    $('progress').hidden = !state.busy;
    const labels = { idle: 'Ready.', building: 'Building your local changes. You can keep using the workspace.', 'rolling-back': 'Selecting the previous release…', succeeded: 'Release selected. Close and reopen LeetAnki when ready.', cancelled: 'Build stopped. Check the selected release above.', failed: 'Update did not complete. See the build output for details.' };
    $('status').textContent = state.supported ? labels[state.status] : 'Updates require the Linux desktop launcher. Version information is still available.';
    $('output').textContent = state.output || 'No build has been started in this session.';
    if (state.status === 'failed') $('details').open = true;
  } catch (error) { $('status').textContent = error.message; }
  finally { loading = false; if (repeat) { repeat = false; void refresh(); } }
}
async function run(action) {
  $('build').disabled = $('rollback').disabled = true;
  try { await window.maintenance.run(action); }
  catch (error) {
    ($('windows-updates').hidden ? $('status') : $('windows-status')).textContent = error.message; return;
  }
  await refresh();
}
$('build').addEventListener('click', () => run('build'));
$('rollback').addEventListener('click', () => run('rollback'));
$('cancel').addEventListener('click', () => run('cancel'));
$('refresh').addEventListener('click', refresh);
$('windows-check').addEventListener('click', () => run('check'));
$('windows-download').addEventListener('click', () => run('download'));
$('windows-install').addEventListener('click', () => run('install'));
window.maintenance.onChange((state) => { if (typeof state?.focusHealth === 'boolean') showHealth(state.focusHealth); void refresh(); });
$('health-tab').addEventListener('click', () => showHealth(true));
$('updates-tab').addEventListener('click', () => showHealth(false));
$('health-check').addEventListener('click', checkHealth);
$('open-log').addEventListener('click', async () => { try { await window.maintenance.run('open-log'); } catch (error) { $('health-message').textContent = error.message; } });
void refresh();

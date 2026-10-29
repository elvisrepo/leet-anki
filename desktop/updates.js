const $ = (id) => document.getElementById(id);
let loading = false, repeat = false;
async function refresh() {
  if (loading) { repeat = true; return; }
  loading = true;
  try {
    const state = await window.maintenance.state();
    $('versions').replaceChildren();
    for (const [label, value] of [['App version', state.appVersion], ['Electron', state.electron], ['Chromium', state.chromium], ['Desktop Node', state.node], ['Platform', state.platform], ['Running build', state.runningBuild || 'Development / untracked host']]) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = label; description.textContent = value; $('versions').append(term, description);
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
  catch (error) { $('status').textContent = error.message; return; }
  await refresh();
}
$('build').addEventListener('click', () => run('build'));
$('rollback').addEventListener('click', () => run('rollback'));
$('cancel').addEventListener('click', () => run('cancel'));
$('refresh').addEventListener('click', refresh);
window.maintenance.onChange(refresh);
void refresh();

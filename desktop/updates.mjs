import { spawn } from 'node:child_process';
import path from 'node:path';
import { releaseStore } from './releases.mjs';

export function desktopUpdates({ root, node, onChange }) {
  const store = releaseStore(path.join(root, '.desktop-builds'));
  let child = null, finished = Promise.resolve(), output = '', status = 'idle', cancelled = false;
  const state = () => ({ busy: Boolean(child), status, output, supported: process.platform === 'linux' && Boolean(node) });
  const publish = () => onChange(state());
  return {
    state,
    releases: () => store.read(),
    run(action) {
      if (!['build', 'rollback'].includes(action)) throw new Error('Unknown desktop update action.');
      if (child) throw new Error('An update or rollback is already running.');
      if (!state().supported) throw new Error('Launch LeetAnki through its Linux desktop launcher to build updates.');
      output = ''; cancelled = false; status = action === 'build' ? 'building' : 'rolling-back';
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE; delete env.LEETANKI_DESKTOP_BUILD;
      child = spawn(node, ['scripts/build-desktop.mjs', ...(action === 'rollback' ? ['--rollback'] : [])], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
      const current = child;
      const append = (data) => { output = (output + data.toString().replace(/\x1b\[[0-9;]*m/g, '')).slice(-30_000); publish(); };
      current.stdout.on('data', append); current.stderr.on('data', append);
      finished = new Promise((resolve) => {
        current.once('error', (error) => append(`\nCould not start update: ${error.message}\n`));
        current.once('close', (code) => {
          child = null; status = code === 0 ? 'succeeded' : cancelled ? 'cancelled' : 'failed';
          publish(); resolve();
        });
      });
      publish();
      return state();
    },
    async cancel() {
      if (child) { cancelled = true; child.kill('SIGTERM'); }
      await finished;
    },
  };
}

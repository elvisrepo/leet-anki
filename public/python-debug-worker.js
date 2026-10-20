/* Module worker that runs the replay-based Python debugger via Pyodide. */

const PYODIDE_VERSION = 'v314.0.7';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;
const DRIVER_URL = '/python-debug-driver.py';

let driverPromise = null;

function getDriver() {
  if (!driverPromise) {
    driverPromise = (async () => {
      const { loadPyodide } = await import(`${PYODIDE_BASE}pyodide.mjs`);
      const pyodide = await loadPyodide({ indexURL: PYODIDE_BASE });
      const response = await fetch(DRIVER_URL);
      if (!response.ok) throw new Error('Could not load the Python debugger driver.');
      pyodide.runPython(await response.text());
      return {
        run: pyodide.globals.get('api_run'),
        start: pyodide.globals.get('api_start'),
        command: pyodide.globals.get('api_command'),
      };
    })();
  }
  return driverPromise;
}

self.onmessage = async (event) => {
  const { id, type, code, breakpoints, action } = event.data;
  try {
    if (!driverPromise) self.postMessage({ id, phase: 'loading' });
    const driver = await getDriver();
    self.postMessage({ id, phase: 'ready' });

    let raw;
    if (type === 'run') raw = driver.run(code);
    else if (type === 'start') raw = driver.start(code, JSON.stringify(breakpoints ?? []));
    else if (type === 'command') raw = driver.command(action);
    else throw new Error('Unknown debugger request.');

    self.postMessage({ id, ...JSON.parse(raw) });
  } catch (err) {
    const message = err && err.message ? String(err.message) : String(err);
    self.postMessage({
      id,
      kind: 'finished',
      ok: false,
      output: '',
      error: message.replace(/^PythonError: /, ''),
    });
  }
};

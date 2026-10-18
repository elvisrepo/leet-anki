/* Module worker that runs Python via Pyodide (loaded lazily from the CDN, cached by the browser).
   Pyodide >= v314 requires a module worker context. */

const PYODIDE_VERSION = 'v314.0.7';
const PYODIDE_BASE = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;

let pyodidePromise = null;

function getPyodide() {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const { loadPyodide } = await import(`${PYODIDE_BASE}pyodide.mjs`);
      return loadPyodide({ indexURL: PYODIDE_BASE });
    })();
  }
  return pyodidePromise;
}

self.onmessage = async (event) => {
  const { id, code } = event.data;
  try {
    if (!pyodidePromise) self.postMessage({ id, phase: 'loading' });
    const pyodide = await getPyodide();
    self.postMessage({ id, phase: 'ready' });
    const out = [];
    pyodide.setStdout({ batched: (s) => out.push(s) });
    pyodide.setStderr({ batched: (s) => out.push(s) });
    await pyodide.runPythonAsync(code);
    self.postMessage({ id, ok: true, output: out.join('\n') });
  } catch (err) {
    const message = err && err.message ? String(err.message) : String(err);
    self.postMessage({ id, ok: false, error: message.replace(/^PythonError: /, '') });
  }
};

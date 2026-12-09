/* =====================================================================
 * py.worker.js — runs Python on this device with Pyodide.
 * ---------------------------------------------------------------------
 * Pyodide is CPython (the standard Python interpreter, written in C)
 * compiled to WebAssembly. About 12 MB is downloaded the first time and
 * then served from the browser cache.
 *
 * For each run we:
 *   1. make a fresh global namespace, so variables from the last run
 *      don't leak into this one (just like starting `python main.py`);
 *   2. replace sys.stdin with the text from the Input box / test case,
 *      so input() and sys.stdin.read() work as usual;
 *   3. stream everything printed to the page;
 *   4. on an exception, send the traceback so explain.js can translate it.
 * ===================================================================== */
// The downloadable site ships Pyodide in vendor/pyodide/. If that folder is
// missing (the copy hosted on claude.ai carries only our own files), the same
// version is loaded from the jsDelivr CDN.
const LOCAL = new URL('../vendor/pyodide/', import.meta.url).href;
const CDN = 'https://cdn.jsdelivr.net/npm/pyodide@314.0.8/';
async function pickBase() {
  try { if ((await fetch(LOCAL + 'pyodide.mjs', { method: 'HEAD' })).ok) return LOCAL; } catch (e) { /* use the CDN */ }
  return CDN;
}
let pyP = null;

function load() {
  if (!pyP) {
    pyP = pickBase().then(base => import(base + 'pyodide.mjs').then(m => m.loadPyodide({ indexURL: base }))).then(py => {
      const dec = new TextDecoder();
      // write() receives raw bytes; decode and forward them immediately.
      py.setStdout({ write: b => { self.postMessage({ type: 'out', text: dec.decode(b, { stream: true }) }); return b.length; } });
      py.setStderr({ write: b => { self.postMessage({ type: 'err', text: dec.decode(b, { stream: true }) }); return b.length; } });
      return py;
    });
  }
  return pyP;
}

self.onmessage = async e => {
  const { code, stdin, warm } = e.data;
  let py;
  try { py = await load(); }
  catch (err) { self.postMessage({ type: 'loaderror', message: String(err && err.message || err) }); return; }
  self.postMessage({ type: 'ready' });
  if (warm) return;                       // just preloading the interpreter
  const t0 = performance.now();
  // Fresh globals with __name__ == "__main__" so `if __name__ == "__main__":` works.
  const g = py.globals.get('dict')();
  g.set('__name__', '__main__');
  try {
    py.globals.get('__import__')('sys').stdin = py.runPython('import io; io.StringIO')(stdin || '');
    await py.runPythonAsync(code, { globals: g, filename: 'main.py' });
    py.runPython('import sys; sys.stdout.flush()');
    self.postMessage({ type: 'done', code: 0, ms: performance.now() - t0 });
  } catch (err) {
    // err.message holds the full Python traceback text.
    const msg = String(err && err.message || err);
    const m = msg.match(/SystemExit: (\d+)/);
    if (/SystemExit/.test(msg)) self.postMessage({ type: 'done', code: m ? +m[1] : 0, ms: performance.now() - t0 });
    else self.postMessage({ type: 'pyerror', message: msg, ms: performance.now() - t0 });
  } finally { g.destroy(); }
};

/* =====================================================================
 * runners.js — one interface for running code in seven languages.
 * ---------------------------------------------------------------------
 * Running code is split into two steps, mirroring how real toolchains work:
 *
 *   prepare(lang, code)  -> compile / type-check ONCE
 *        C, C++      Clang -> WebAssembly program        (cpp.worker.js)
 *        TypeScript  type-check + strip types -> JS       (ts.worker.js)
 *        JavaScript  nothing to do (the browser runs JS directly)
 *        Python      nothing to do (syntax is checked when it runs)
 *        Java        see java notes below
 *        Rust        no in-browser compiler exists that fits here
 *
 *   execute(prep, stdin, timeoutMs) -> run once with some input
 *        each run happens in a fresh Web Worker; if it is still going
 *        after timeoutMs we terminate it and report a time-out, which
 *        is how an infinite loop is caught without freezing the page.
 *
 * Checking an exercise = prepare once, then execute once per test case.
 * ===================================================================== */
(function () {
  const W = path => new URL(path, location.href);
  let cppW = null, tsW = null, pyW = null;
  let seq = 0;
  const listeners = new Set();           // status listeners (download progress etc.)
  const status = s => listeners.forEach(f => f(s));
  GW.onRunnerStatus = f => { listeners.add(f); return () => listeners.delete(f); };

  // Languages and what the page should say about them.
  GW.LANGS = {
    c: { name: 'C', file: 'main.c', runs: true },
    cpp: { name: 'C++', file: 'main.cpp', runs: true },
    python: { name: 'Python', file: 'main.py', runs: true },
    js: { name: 'JavaScript', file: 'main.js', runs: true },
    ts: { name: 'TypeScript', file: 'main.ts', runs: true },
    java: { name: 'Java', file: 'Main.java', runs: false },
    rust: { name: 'Rust', file: 'main.rs', runs: false }
  };

  // ---------- C / C++ ----------
  function cppWorker() {
    if (cppW) return cppW;
    cppW = new Worker(W('workers/cpp.worker.js'), { type: 'module' });
    cppW.pending = new Map();
    cppW.onmessage = e => {
      const m = e.data;
      if (m.type === 'progress') status({ lang: 'cpp', phase: 'download', done: m.done, total: m.total, cached: m.cached });
      else if (m.type === 'ready') status({ lang: 'cpp', phase: 'ready' });
      else if (m.type === 'compiled') { const p = cppW.pending.get(m.id); cppW.pending.delete(m.id); p && p(m); }
    };
    cppW.onerror = e => {
      for (const p of cppW.pending.values()) p({ ok: false, log: 'The compiler failed to start: ' + (e.message || 'unknown error') + '. Reload the page to try again.' });
      cppW.pending.clear(); cppW = null;
    };
    return cppW;
  }

  // Turn clang's text output into a list of {line, col, severity, message, snippet}.
  // Example input line: "main.c:4:5: error: use of undeclared identifier 'x'"
  function parseClang(log, file) {
    const out = []; const lines = log.split('\n');
    // Any "path:line:col: severity: message" line. Errors inside library
    // headers (path is not main.c/main.cpp) keep line 0 so we don't point at
    // the wrong line of YOUR file; the "In file included from main.cpp:N"
    // line above them tells us which of your lines pulled the header in.
    const re = /^(.*?):(\d+):(\d+): (fatal error|error|warning|note): (.*)$/;
    let includeLine = 0;
    for (let i = 0; i < lines.length; i++) {
      const inc = lines[i].match(/^In file included from main\.c(?:pp)?:(\d+)/);
      if (inc) { includeLine = +inc[1]; continue; }
      const m = lines[i].match(re);
      if (m) {
        const mine = /(^|\/)main\.c(pp)?$/.test(m[1]);
        const d = { line: mine ? +m[2] : includeLine, col: mine ? +m[3] : 0, severity: m[4] === 'fatal error' ? 'error' : m[4], message: m[5], snippet: '', where: mine ? '' : m[1].replace(/^\/usr\/include\//, '') };
        // The next lines (until the next diagnostic) are the code + "^" caret.
        const snip = [];
        while (i + 1 < lines.length && !re.test(lines[i + 1]) && !/^In file included/.test(lines[i + 1]) && !/^\d+ (error|warning)s? generated/.test(lines[i + 1]) && !/^wasm-ld/.test(lines[i + 1])) snip.push(lines[++i]);
        d.snippet = snip.join('\n').trimEnd();
        if (d.severity === 'note' && out.length) out[out.length - 1].notes = (out[out.length - 1].notes || []).concat(d);
        else out.push(d);
        includeLine = 0;
        continue;
      }
      const l = lines[i].match(/^wasm-ld: error: (?:.*?: )?(undefined symbol: .*|.*)$/);
      if (l) out.push({ line: 0, col: 0, severity: 'error', message: l[1], link: true, snippet: '' });
    }
    return out;
  }

  // ---------- TypeScript ----------
  function tsWorker() {
    if (tsW) return tsW;
    tsW = new Worker(W('workers/ts.worker.js'));
    tsW.pending = new Map();
    tsW.onmessage = e => { const p = tsW.pending.get(e.data.id); tsW.pending.delete(e.data.id); p && p(e.data); };
    tsW.onerror = () => { for (const p of tsW.pending.values()) p({ js: '', diagnostics: [{ line: 0, col: 0, severity: 'error', message: 'The TypeScript compiler failed to load. Reload the page to try again.' }] }); tsW.pending.clear(); tsW = null; };
    return tsW;
  }

  // ---------- Python ----------
  function pyWorker() {
    if (pyW) return pyW;
    pyW = new Worker(W('workers/py.worker.js'), { type: 'module' });
    status({ lang: 'python', phase: 'loading' });
    return pyW;
  }

  GW.prepare = async function (lang, code) {
    if (lang === 'c' || lang === 'cpp') {
      const w = cppWorker(); const id = ++seq;
      status({ lang: 'cpp', phase: 'compiling' });
      const r = await new Promise(res => { w.pending.set(id, res); w.postMessage({ id, lang, code }); });
      const diags = parseClang(r.log || '', GW.LANGS[lang].file);
      if (!r.ok && !diags.length) diags.push({ line: 0, col: 0, severity: 'error', message: (r.log || 'Compilation failed').trim(), snippet: '' });
      return { lang, ok: !!r.ok, payload: r.wasm, diagnostics: diags, log: r.log || '', ms: r.ms };
    }
    if (lang === 'ts') {
      const w = tsWorker(); const id = ++seq;
      status({ lang: 'ts', phase: 'compiling' });
      const r = await new Promise(res => { w.pending.set(id, res); w.postMessage({ id, code }); });
      return { lang, ok: true, payload: r.js, diagnostics: r.diagnostics || [], ms: r.ms };
    }
    if (lang === 'js' || lang === 'python') return { lang, ok: true, payload: code, diagnostics: [] };
    return { lang, ok: false, unsupported: true, diagnostics: [] };
  };

  // Run a prepared program once. Resolves to
  // { stdout, stderr, exitCode, error?: {kind, message, line?, stack?}, timedOut, ms }
  GW.execute = function (prep, stdin, timeoutMs = 4000, onOut) {
    return new Promise(resolve => {
      const res = { stdout: '', stderr: '', exitCode: 0, timedOut: false, ms: 0 };
      let w, timer, started = performance.now();
      const finish = () => { clearTimeout(timer); res.ms = res.ms || Math.round(performance.now() - started); resolve(res); };
      const onMsg = e => {
        const m = e.data;
        if (m.type === 'out') { res.stdout += m.text; onOut && onOut('out', m.text); }
        else if (m.type === 'err') { res.stderr += m.text; onOut && onOut('err', m.text); }
        else if (m.type === 'ready') { started = performance.now(); armTimer(); }
        else if (m.type === 'done') { res.exitCode = m.code; res.outputLimit = !!m.limit; res.ms = Math.round(m.ms); cleanup(); finish(); }
        else if (m.type === 'trap') { res.error = { kind: 'trap', message: m.message, stack: m.stack }; res.exitCode = 134; cleanup(); finish(); }
        else if (m.type === 'jserror') { res.error = { kind: 'js', name: m.name, message: m.message, stack: m.stack }; res.exitCode = 1; cleanup(); finish(); }
        else if (m.type === 'pyerror') { res.error = { kind: 'python', message: m.message }; res.exitCode = 1; cleanup(); finish(); }
        else if (m.type === 'loaderror') { res.error = { kind: 'load', message: 'Python failed to load: ' + m.message }; cleanup(); pyW && pyW.terminate(); pyW = null; finish(); }
      };
      const armTimer = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          // Still running: assume an infinite loop (or far too slow), stop it.
          res.timedOut = true; res.exitCode = -1;
          w.terminate(); if (w === pyW) pyW = null;
          finish();
        }, timeoutMs);
      };
      let cleanup = () => {};
      if (prep.lang === 'c' || prep.lang === 'cpp') {
        w = new Worker(W('workers/wasi.worker.js'));
        w.onmessage = onMsg; cleanup = () => w.terminate();
        w.onerror = e => { res.error = { kind: 'load', message: e.message }; cleanup(); finish(); };
        armTimer();
        w.postMessage({ wasm: prep.payload, stdin });
      } else if (prep.lang === 'js' || prep.lang === 'ts') {
        w = new Worker(W('workers/js.worker.js'));
        w.onmessage = onMsg; cleanup = () => w.terminate();
        w.onerror = e => { e.preventDefault && e.preventDefault(); res.error = { kind: 'js', name: 'Error', message: e.message, stack: '' }; cleanup(); finish(); };
        armTimer();
        w.postMessage({ code: prep.payload, stdin, filename: prep.lang === 'ts' ? 'main.js' : 'main.js' });
      } else if (prep.lang === 'python') {
        w = pyWorker();
        w.onmessage = onMsg; cleanup = () => {};
        // The timer starts only once Pyodide reports "ready" — the first
        // load (downloading ~12 MB) must not count as your program's time.
        w.postMessage({ code: prep.payload, stdin });
      } else {
        res.error = { kind: 'unsupported' }; finish();
      }
    });
  };

  // Start downloading a runtime early (e.g. when an exercise page opens).
  GW.warm = function (lang) {
    if (lang === 'c' || lang === 'cpp') GW.prepare('c', 'int main(void){return 0;}');
    else if (lang === 'python') { const w = pyWorker(); const prev = w.onmessage; w.onmessage = e => { if (e.data.type === 'ready') status({ lang: 'python', phase: 'ready' }); if (prev) prev(e); }; w.postMessage({ warm: true }); }
    else if (lang === 'ts') { const w = tsWorker(); w.postMessage({ id: ++seq, warm: true }); }
  };

  // ---------- comparing output with a test's expected output ----------
  // Rules (the same ones most lab judges use):
  //   - Windows/Unix line endings are treated the same;
  //   - spaces at the END of a line and blank lines at the END are ignored;
  //   - everything else must match exactly.
  // mode 'tokens' compares whitespace-separated words only (for problems
  // where layout doesn't matter); 'float' also allows 1e-6 rounding error.
  GW.compareOutput = function (got, want, mode) {
    const norm = s => String(s).replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');
    if (mode === 'tokens' || mode === 'float') {
      const a = norm(got).split(/\s+/).filter(Boolean), b = norm(want).split(/\s+/).filter(Boolean);
      if (a.length !== b.length) return { pass: false, line: Math.min(a.length, b.length) };
      for (let i = 0; i < a.length; i++) {
        if (a[i] === b[i]) continue;
        if (mode === 'float' && !isNaN(a[i]) && !isNaN(b[i]) && Math.abs(+a[i] - +b[i]) <= 1e-6 * Math.max(1, Math.abs(+b[i]))) continue;
        return { pass: false, token: i };
      }
      return { pass: true };
    }
    const A = norm(got), B = norm(want);
    if (A === B) return { pass: true };
    const al = A.split('\n'), bl = B.split('\n');
    let i = 0; while (i < al.length && i < bl.length && al[i] === bl[i]) i++;
    return { pass: false, line: i };           // first differing line (0-based)
  };
})();

/* =====================================================================
 * js.worker.js — runs JavaScript (and compiled TypeScript) in isolation.
 * ---------------------------------------------------------------------
 * Your browser already contains a JavaScript engine (V8 in Chrome/Edge,
 * SpiderMonkey in Firefox, JavaScriptCore in Safari), so nothing is
 * downloaded. The code runs inside a Web Worker: it cannot touch the page,
 * and the page terminates the worker if it runs too long.
 *
 * Node.js-style helpers are provided so course code matches what you'd
 * write in a lab or on LeetCode-style judges:
 *   console.log / error / table      printed like Node prints them
 *   require('fs').readFileSync(0)    the whole input as a string
 *   prompt() / input()               the next input line (or null at the end)
 * The program counts as finished when no timers are left pending, so
 * setTimeout/Promise examples work as they would in Node.
 * ===================================================================== */
self.onmessage = e => {
  const { code, stdin, filename } = e.data;
  const post = m => self.postMessage(m);
  const lines = String(stdin || '').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  let li = 0;

  // A small version of Node's util.inspect, so objects print readably.
  function show(v, depth = 0, seen = new Set()) {
    if (typeof v === 'string') return depth ? JSON.stringify(v).replace(/^"|"$/g, "'") : v;
    if (v === null || typeof v !== 'object' && typeof v !== 'function') {
      if (typeof v === 'bigint') return v + 'n';
      if (Object.is(v, -0)) return '-0';
      return String(v);
    }
    if (typeof v === 'function') return v.toString().startsWith('class') ? `[class ${v.name}]` : `[Function: ${v.name || '(anonymous)'}]`;
    if (seen.has(v)) return '[Circular]';
    if (depth > 3) return Array.isArray(v) ? '[Array]' : '[Object]';
    seen.add(v);
    const inner = x => show(x, depth + 1, seen) === '' && typeof x === 'string' ? "''" : (typeof x === 'string' ? `'${x}'` : show(x, depth + 1, seen));
    let r;
    if (v instanceof Error) r = v.stack || String(v);
    else if (Array.isArray(v)) r = v.length ? '[ ' + v.map(inner).join(', ') + ' ]' : '[]';
    else if (v instanceof Map) r = `Map(${v.size}) {` + (v.size ? ' ' + [...v].map(([k, x]) => inner(k) + ' => ' + inner(x)).join(', ') + ' ' : '') + '}';
    else if (v instanceof Set) r = `Set(${v.size}) {` + (v.size ? ' ' + [...v].map(inner).join(', ') + ' ' : '') + '}';
    else {
      const name = v.constructor && v.constructor !== Object ? v.constructor.name + ' ' : '';
      const ks = Object.keys(v);
      r = name + (ks.length ? '{ ' + ks.map(k => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : `'${k}'`) + ': ' + inner(v[k])).join(', ') + ' }' : '{}');
    }
    seen.delete(v);
    return r;
  }
  // printf-style %s %d %i %f %o %j like Node, then the remaining args.
  const fmt = args => {
    if (typeof args[0] === 'string' && /%[sdifoOj%]/.test(args[0])) {
      let i = 1;
      const s = args[0].replace(/%[sdifoOj%]/g, t => {
        if (t === '%%') return '%';
        const a = args[i++];
        if (t === '%d' || t === '%i') return String(parseInt(a));
        if (t === '%f') return String(parseFloat(a));
        if (t === '%j') return JSON.stringify(a);
        return show(a, t === '%s' ? 0 : 1);
      });
      return [s, ...args.slice(i).map(a => show(a))].join(' ');
    }
    return args.map(a => show(a)).join(' ');
  };
  let outBytes = 0;
  const write = (type, s) => {
    outBytes += s.length;
    if (outBytes > (1 << 20)) throw new Error('Output limit reached (1 MB). Is something printing in an endless loop?');
    post({ type, text: s + '\n' });
  };
  self.console = {
    log: (...a) => write('out', fmt(a)), info: (...a) => write('out', fmt(a)),
    error: (...a) => write('err', fmt(a)), warn: (...a) => write('err', fmt(a)),
    table: d => write('out', show(d)), debug: (...a) => write('out', fmt(a))
  };
  self.prompt = self.input = () => (li < lines.length ? lines[li++] : null);
  self.require = name => {
    if (name === 'fs') return { readFileSync: () => String(stdin || '') };
    if (name === 'readline') throw new Error("readline isn't available here: use require('fs').readFileSync(0, 'utf8') or prompt() to read input.");
    throw new Error(`Cannot find module '${name}' (only 'fs' is available in this sandbox)`);
  };
  self.process = { stdout: { write: s => { post({ type: 'out', text: String(s) }); return true; } }, argv: [], env: {}, exit: c => { throw { __exit: c | 0 }; } };

  // Count pending timers so we know when an async program has finished.
  let pending = 0;
  const st = self.setTimeout.bind(self), ct = self.clearTimeout.bind(self), si = self.setInterval.bind(self), ci = self.clearInterval.bind(self);
  const live = new Set();
  self.setTimeout = (f, ms, ...a) => { pending++; const id = st(() => { pending--; live.delete(id); guard(() => f(...a)); }, ms); live.add(id); return id; };
  self.clearTimeout = id => { if (live.delete(id)) pending--; ct(id); };
  self.setInterval = (f, ms, ...a) => { pending++; const id = si(() => guard(() => f(...a)), ms); live.add(id); return id; };
  self.clearInterval = id => { if (live.delete(id)) pending--; ci(id); };

  const t0 = performance.now();
  let finished = false;
  const fail = err => {
    if (finished) return; finished = true;
    if (err && err.__exit !== undefined) { post({ type: 'done', code: err.__exit, ms: performance.now() - t0 }); return; }
    post({ type: 'jserror', name: err && err.name || 'Error', message: String(err && err.message || err), stack: String(err && err.stack || '') });
  };
  function guard(f) { try { f(); } catch (err) { fail(err); } }
  self.onunhandledrejection = ev => { ev.preventDefault(); fail(ev.reason); };

  try {
    // Indirect eval runs the code in global scope. sourceURL names the file
    // so error stacks say "main.js:LINE:COL" and we can point at the line.
    (0, eval)(code + '\n//# sourceURL=' + (filename || 'main.js'));
  } catch (err) { fail(err); return; }
  // Wait until all timers are done (checked every 15 ms, after microtasks).
  const tick = () => { if (finished) return; if (pending <= 0) { finished = true; post({ type: 'done', code: 0, ms: performance.now() - t0 }); } else st(tick, 15); };
  st(tick, 0);
};

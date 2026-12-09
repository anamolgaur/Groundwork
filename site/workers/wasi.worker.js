/* =====================================================================
 * wasi.worker.js — runs a compiled C/C++ program (wasm32-wasi).
 * ---------------------------------------------------------------------
 * A C program expects an operating system: somewhere to read input from,
 * somewhere to print to, a clock, a way to exit. WASI ("WebAssembly System
 * Interface") is the small set of functions a wasm program imports for
 * that. We implement just the ones a console program needs:
 *   fd_write  -> stdout (fd 1) / stderr (fd 2), streamed back to the page
 *   fd_read   -> stdin  (fd 0), from the "Input" box or a test case
 *   proc_exit -> end of program, with its exit code
 *   clock_time_get, random_get, args/environ (empty), fd_fdstat_get …
 * Anything else answers ENOSYS ("not supported") instead of crashing.
 * The page starts a fresh worker for every run and simply terminates it
 * if it runs too long — that is how infinite loops are stopped.
 * ===================================================================== */
const ESUCCESS = 0, EBADF = 8, ENOSYS = 52, ESPIPE = 70;
const OUT_LIMIT = 1 << 20;     // 1 MB of output is plenty; stops runaway printing

class Exit extends Error { constructor(code) { super('exit ' + code); this.code = code; } }

self.onmessage = async e => {
  const { wasm, stdin } = e.data;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const input = enc.encode(stdin || '');
  let inPos = 0, outBytes = 0, buf = '', last = Date.now(), mem;
  const flush = (force) => {
    if (buf && (force || buf.length > 4096 || Date.now() - last > 40)) { self.postMessage({ type: 'out', text: buf }); buf = ''; last = Date.now(); }
  };
  const view = () => new DataView(mem.buffer);
  const bytes = () => new Uint8Array(mem.buffer);

  const wasi = {
    fd_write(fd, iovs, n, nwritten) {
      if (fd !== 1 && fd !== 2) return EBADF;
      const dv = view(); let total = 0, s = '';
      for (let i = 0; i < n; i++) {
        const p = dv.getUint32(iovs + 8 * i, true), l = dv.getUint32(iovs + 8 * i + 4, true);
        s += dec.decode(bytes().subarray(p, p + l), { stream: true }); total += l;
      }
      outBytes += total;
      if (outBytes > OUT_LIMIT) { buf += s; flush(true); throw new Exit('output-limit'); }
      if (fd === 2) { flush(true); self.postMessage({ type: 'err', text: s }); }
      else { buf += s; flush(false); }
      dv.setUint32(nwritten, total, true);
      return ESUCCESS;
    },
    fd_read(fd, iovs, n, nread) {
      if (fd !== 0) return EBADF;
      const dv = view(); let total = 0;
      for (let i = 0; i < n; i++) {
        const p = dv.getUint32(iovs + 8 * i, true), l = dv.getUint32(iovs + 8 * i + 4, true);
        const chunk = input.subarray(inPos, inPos + l);
        bytes().set(chunk, p); inPos += chunk.length; total += chunk.length;
        if (chunk.length < l) break;          // end of input
      }
      dv.setUint32(nread, total, true);
      return ESUCCESS;
    },
    fd_fdstat_get(fd, ptr) {
      if (fd > 2) return EBADF;
      const dv = view();
      dv.setUint8(ptr, 2);                    // filetype: character device (a terminal)
      dv.setUint16(ptr + 2, 0, true);
      dv.setBigUint64(ptr + 8, 0xffffffffn, true);
      dv.setBigUint64(ptr + 16, 0xffffffffn, true);
      return ESUCCESS;
    },
    fd_seek() { return ESPIPE; },
    fd_close() { return ESUCCESS; },
    fd_prestat_get() { return EBADF; },       // "no folders are shared with the program"
    fd_prestat_dir_name() { return EBADF; },
    args_sizes_get(c, s) { const dv = view(); dv.setUint32(c, 0, true); dv.setUint32(s, 0, true); return ESUCCESS; },
    args_get() { return ESUCCESS; },
    environ_sizes_get(c, s) { const dv = view(); dv.setUint32(c, 0, true); dv.setUint32(s, 0, true); return ESUCCESS; },
    environ_get() { return ESUCCESS; },
    clock_time_get(id, prec, out) {
      // Nanoseconds. id 0 = wall clock, others = monotonic.
      const ns = id === 0 ? BigInt(Date.now()) * 1000000n : BigInt(Math.round(performance.now() * 1e6));
      view().setBigUint64(out, ns, true); return ESUCCESS;
    },
    clock_res_get(id, out) { view().setBigUint64(out, 1000n, true); return ESUCCESS; },
    random_get(p, l) { crypto.getRandomValues(bytes().subarray(p, p + l)); return ESUCCESS; },
    sched_yield() { return ESUCCESS; },
    proc_exit(code) { throw new Exit(code); }
  };
  // Any import we did not write answers "not supported".
  const imports = { wasi_snapshot_preview1: new Proxy(wasi, { get: (t, k) => t[k] || (() => ENOSYS) }) };

  const t0 = performance.now();
  try {
    const mod = await WebAssembly.compile(wasm);
    const inst = await WebAssembly.instantiate(mod, imports);
    mem = inst.exports.memory;
    inst.exports._start();
    flush(true);
    self.postMessage({ type: 'done', code: 0, ms: performance.now() - t0 });
  } catch (err) {
    flush(true);
    if (err instanceof Exit) {
      if (err.code === 'output-limit') self.postMessage({ type: 'done', code: -1, limit: true, ms: performance.now() - t0 });
      else self.postMessage({ type: 'done', code: err.code, ms: performance.now() - t0 });
    } else {
      // A WebAssembly trap: a sanitizer check fired, memory was accessed out
      // of bounds, or the call stack overflowed. The stack names functions.
      // A C++ exception that no catch block handled arrives here as a
      // WebAssembly.Exception object.
      const uncaught = typeof WebAssembly.Exception === 'function' && err instanceof WebAssembly.Exception;
      self.postMessage({ type: 'trap', message: uncaught ? 'uncaught C++ exception' : String(err && err.message || err), stack: String(err && err.stack || ''), ms: performance.now() - t0 });
    }
  }
};

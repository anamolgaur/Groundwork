/* =====================================================================
 * cpp.worker.js — compiles C and C++ to WebAssembly, on this device.
 * ---------------------------------------------------------------------
 * The compiler is real Clang + LLD (LLVM 22, from the YoWASP project),
 * itself compiled to WebAssembly. It turns your source into a small
 * wasm32-wasi program, which wasi.worker.js then runs.
 *
 * Big download, once: the compiler is ~74 MB plus ~22 MB of headers and
 * libraries. We split the compiler into three parts (hosting limits allow
 * at most 32 MB per file), join them here, and keep the joined bytes in
 * IndexedDB so later visits start without downloading again.
 *
 * The compiler bundle fetches "./llvm.core.wasm" and "./llvm-resources.tar"
 * with fetch(). We replace fetch() BEFORE importing it, so those two
 * requests are answered from our joined/cached bytes instead.
 * ===================================================================== */

import { STDCPP } from './stdcpp.js';

// Where the compiler comes from. The downloadable site ships it in
// vendor/clang/ (trimmed headers + our exception runtime). If that folder
// isn't there (the version hosted on claude.ai carries only the files we
// wrote), the same YoWASP package is loaded from the jsDelivr CDN instead.
// The CDN build has no C++ exception runtime, so try/catch is unavailable.
const LOCAL = new URL('../vendor/clang/', import.meta.url);
const CDN = new URL('https://cdn.jsdelivr.net/npm/@yowasp/clang@22.0.0-git20695-13/gen/');
const VERSION = 'llvm22-gw6';            // bump to invalidate the cache
let BASE = LOCAL, isLocal = true;
const modeP = (async () => {
  try {
    const r = await fetch(new URL('bundle.js', LOCAL), { method: 'HEAD' });
    if (r.ok) return;
  } catch (e) { /* not there: fall through to the CDN */ }
  BASE = CDN; isLocal = false;
  shown.total = 104 * 1024 * 1024;        // the CDN's headers aren't trimmed
})();
const realFetch = self.fetch.bind(self);
const post = m => self.postMessage(m);

// ---------- tiny IndexedDB key/value cache (all failures are ignored) ----------
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('groundwork-runtimes', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function cacheGet(key) {
  try { const db = await idb(); return await new Promise(res => { const q = db.transaction('files').objectStore('files').get(key); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); }
  catch (e) { return undefined; }
}
async function cachePut(key, val) {
  try { const db = await idb(); await new Promise(res => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(val, key); t.oncomplete = res; t.onerror = res; }); }
  catch (e) { /* storage full or blocked: we simply download again next time */ }
}

// Download a list of URLs into one ArrayBuffer, reporting progress so the
// page can show "Downloading the C/C++ compiler: 40 of 96 MB".
let shown = { done: 0, total: 96 * 1024 * 1024 };
async function download(urls) {
  const chunks = [];
  for (const u of urls) {
    const resp = await realFetch(u);
    if (!resp.ok) throw new Error('Could not download ' + u.split('/').pop() + ' (HTTP ' + resp.status + ')');
    const reader = resp.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); shown.done += value.length;
      post({ type: 'progress', done: shown.done, total: shown.total });
    }
  }
  const size = chunks.reduce((a, c) => a + c.length, 0);
  const all = new Uint8Array(size); let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.length; }
  return all.buffer;
}

async function getFile(key, urls) {
  const hit = await cacheGet(VERSION + ':' + key);
  if (hit) { shown.done += hit.byteLength; post({ type: 'progress', done: shown.done, total: shown.total, cached: true }); return hit; }
  const buf = await download(urls);
  await cachePut(VERSION + ':' + key, buf);
  return buf;
}

// Intercept the bundle's requests for the two big files.
self.fetch = async (url, init) => {
  const u = String(url);
  if (u.endsWith('/llvm.core.wasm')) {
    const parts = isLocal ? [0, 1, 2].map(i => new URL('llvm.core.wasm.part' + i, BASE).href)   // split: hosting limit
                          : [new URL('llvm.core.wasm', BASE).href];                             // CDN: one file
    const buf = await getFile(isLocal ? 'core' : 'cdn-core', parts);
    return new Response(buf, { headers: { 'Content-Type': 'application/wasm' } });
  }
  if (u.endsWith('/llvm-resources.tar')) {
    const buf = await getFile(isLocal ? 'tar' : 'cdn-tar', [new URL('llvm-resources.tar', BASE).href]);
    return new Response(buf, { headers: { 'Content-Type': 'application/x-tar' } });
  }
  return realFetch(url, init);
};

let clangP = null;
function loadClang() {
  if (!clangP) clangP = modeP.then(() => import(new URL('bundle.js', BASE).href)).then(m => m.runClang);
  return clangP;
}

// Compiler flags, and why each one is there:
//   -O1                  some optimisation, still fast to compile
//   -Wall                turn on the warnings that catch most beginner bugs
//   -fsanitize=…         insert checks for undefined behaviour: null pointer
//   -fsanitize-trap=all  use, array index out of bounds (for fixed-size
//                        arrays), signed overflow, divide by zero, bad shifts,
//                        falling off a non-void function. A failed check stops
//                        the program (a "trap"); explain.js turns that into
//                        plain English. Real machines would often just
//                        continue with garbage, which is much harder to debug.
//   -z stack-size=8MB    deep recursion (DFS, naive Fibonacci) needs room
//   --stack-first        put the stack at the bottom of memory, so a stack
//                        overflow traps instead of silently corrupting data
//   -fwasm-exceptions    C++ try/throw/catch, using the browser's native
//                        WebAssembly exception support + our small libeh.a
//   -I/usr/include/groundwork  provides <bits/stdc++.h>, which Striver/LeetCode
//                        style code uses and libc++ does not ship
const SAN = '-fsanitize=null,bounds,signed-integer-overflow,integer-divide-by-zero,shift,return,vla-bound,unreachable';
const COMMON = ['-O1', '-Wall', SAN, '-fsanitize-trap=all', '-Wl,-z,stack-size=8388608', '-Wl,--stack-first', '-fno-color-diagnostics'];

self.onmessage = async e => {
  const { id, lang, code, std } = e.data;
  const dec = new TextDecoder();
  let log = '';
  const stderr = b => { if (b) log += dec.decode(b, { stream: true }); };
  try {
    const runClang = await loadClang();
    post({ type: 'ready' });
    const isC = lang === 'c';
    const file = isC ? 'main.c' : 'main.cpp';
    const files = { [file]: code };
    let args;
    if (isC) args = ['clang', '-std=' + (std || 'c17'), ...COMMON, file, '-lm', '-o', 'a.out'];
    else if (isLocal) args = ['clang++', '-std=' + (std || 'c++17'), ...COMMON, '-fwasm-exceptions', '-I/usr/include/groundwork', file, '/usr/lib/groundwork/libeh.a', '-o', 'a.out'];
    else {
      // CDN build: no exception runtime, and <bits/stdc++.h> passed in as a file
      files.gw = { bits: { 'stdc++.h': STDCPP } };
      args = ['clang++', '-std=' + (std || 'c++17'), ...COMMON, '-fno-exceptions', '-Igw', file, '-o', 'a.out'];
    }
    const t0 = performance.now();
    const out = await runClang(args, files, { stdout: stderr, stderr });
    post({ id, type: 'compiled', ok: true, wasm: out['a.out'], log, ms: Math.round(performance.now() - t0) });
  } catch (err) {
    // A compile error makes clang exit with status 1: the useful part is
    // the diagnostic text we collected from stderr, not the JS exception.
    post({ id, type: 'compiled', ok: false, log: log || String(err && err.message || err) });
  }
};

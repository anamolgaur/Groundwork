/* =====================================================================
 * ts.worker.js — type-checks and compiles TypeScript on this device.
 * ---------------------------------------------------------------------
 * TypeScript is JavaScript plus types. Browsers can't run it directly, so
 * the official TypeScript compiler (typescript.js, the same code `tsc`
 * runs) does two jobs here:
 *   1. TYPE-CHECK: build a tiny in-memory "project" with your file plus
 *      the standard library declarations (lib.es2022 …) and collect every
 *      diagnostic, e.g. TS2322 "Type 'string' is not assignable to 'number'".
 *   2. EMIT: strip the types and output plain JavaScript, which the page
 *      then runs in js.worker.js.
 * Like `tsc`, type errors are reported but don't block running — the
 * page shows them and lets you decide (exercises require zero errors).
 * ===================================================================== */
// Local copy first (downloadable site); the jsDelivr CDN if it isn't there
// (the copy hosted on claude.ai carries only our own files).
const TS_CDN = 'https://cdn.jsdelivr.net/npm/typescript@5.9.3/lib/';
let tsLocal = true;
try { importScripts('../vendor/ts/typescript.js'); }
catch (e) { tsLocal = false; importScripts(TS_CDN + 'typescript.js'); }

// Declarations for the helpers js.worker.js provides (console, prompt …),
// so the type-checker knows they exist.
const GLOBALS = `
declare var console: { log(...a: any[]): void; error(...a: any[]): void; warn(...a: any[]): void; info(...a: any[]): void; table(d: any): void; debug(...a: any[]): void };
declare function prompt(): string | null;
declare function input(): string | null;
declare function require(name: 'fs'): { readFileSync(fd: number | string, enc?: string): string };
declare var process: { stdout: { write(s: string): boolean }, argv: string[], env: Record<string, string | undefined>, exit(code?: number): never };
declare function setTimeout(f: (...a: any[]) => void, ms?: number, ...a: any[]): number;
declare function clearTimeout(id?: number): void;
declare function setInterval(f: (...a: any[]) => void, ms?: number, ...a: any[]): number;
declare function clearInterval(id?: number): void;
`;

let libsP = null;
// The standard library declarations (lib.es2022.d.ts and the files it
// references). Locally they are bundled into libs.json; from the CDN we fetch
// the same files one by one.
const LIB_NAMES = ['es5', 'decorators', 'decorators.legacy', 'es2015', 'es2015.collection', 'es2015.core', 'es2015.generator', 'es2015.iterable', 'es2015.promise', 'es2015.proxy', 'es2015.reflect', 'es2015.symbol', 'es2015.symbol.wellknown', 'es2016', 'es2016.array.include', 'es2016.intl', 'es2017', 'es2017.arraybuffer', 'es2017.date', 'es2017.intl', 'es2017.object', 'es2017.sharedmemory', 'es2017.string', 'es2017.typedarrays', 'es2018', 'es2018.asyncgenerator', 'es2018.asynciterable', 'es2018.intl', 'es2018.promise', 'es2018.regexp', 'es2019', 'es2019.array', 'es2019.intl', 'es2019.object', 'es2019.string', 'es2019.symbol', 'es2020', 'es2020.bigint', 'es2020.date', 'es2020.intl', 'es2020.number', 'es2020.promise', 'es2020.sharedmemory', 'es2020.string', 'es2020.symbol.wellknown', 'es2021', 'es2021.intl', 'es2021.promise', 'es2021.string', 'es2021.weakref', 'es2022', 'es2022.array', 'es2022.error', 'es2022.intl', 'es2022.object', 'es2022.regexp', 'es2022.string'].map(n => 'lib.' + n + '.d.ts');
async function fetchLibs() {
  if (tsLocal) return (await fetch('../vendor/ts/libs.json')).json();
  const texts = await Promise.all(LIB_NAMES.map(n => fetch(TS_CDN + n).then(r => r.text())));
  return Object.fromEntries(LIB_NAMES.map((n, i) => [n, texts[i]]));
}
const loadLibs = () => libsP || (libsP = fetchLibs());

self.onmessage = async e => {
  const { id, code, warm } = e.data;
  const libs = await loadLibs();
  if (warm) { self.postMessage({ id, type: 'ready' }); return; }
  const files = Object.assign({}, libs, { 'main.ts': code, 'globals.d.ts': GLOBALS });
  const options = {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, strict: true,
    noEmitOnError: false, lib: ['lib.es2022.d.ts'], types: [], skipLibCheck: true,
    noUnusedLocals: false, noImplicitReturns: true, noFallthroughCasesInSwitch: true
  };
  // A compiler host that reads from our in-memory files instead of a disk.
  const host = {
    getSourceFile: (name, lv) => files[name] !== undefined ? ts.createSourceFile(name, files[name], lv, true) : undefined,
    getDefaultLibFileName: () => 'lib.es2022.d.ts',
    getDefaultLibLocation: () => '',
    writeFile: (name, text) => { if (name.endsWith('.js')) out = text; },
    getCurrentDirectory: () => '', getDirectories: () => [], fileExists: n => files[n] !== undefined,
    readFile: n => files[n], getCanonicalFileName: n => n, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n'
  };
  let out = '';
  const t0 = performance.now();
  const program = ts.createProgram(['main.ts', 'globals.d.ts'], options, host);
  const diags = ts.getPreEmitDiagnostics(program).filter(d => !d.file || d.file.fileName === 'main.ts');
  program.emit(program.getSourceFile('main.ts'));
  const list = diags.map(d => {
    const pos = d.file && d.start != null ? d.file.getLineAndCharacterOfPosition(d.start) : { line: 0, character: 0 };
    return { line: pos.line + 1, col: pos.character + 1, code: d.code, severity: d.category === 1 ? 'error' : 'warning', message: ts.flattenDiagnosticMessageText(d.messageText, '\n') };
  });
  // Without a module system, TypeScript may still add "export {}" — strip it.
  out = out.replace(/^export \{\};?\s*$/m, '');
  self.postMessage({ id, type: 'compiled', js: out, diagnostics: list, ms: Math.round(performance.now() - t0) });
};

// Type-checks one TypeScript file with the same options and globals the
// site uses (workers/ts.worker.js) and writes the compiled JavaScript.
// Exit code 1 if there are type errors.
import ts from '/tmp/pk/ts/package/lib/typescript.js';
import fs from 'node:fs';
const [file, outFile] = process.argv.slice(2);
const GLOBALS = `declare var console: { log(...a: any[]): void; error(...a: any[]): void; warn(...a: any[]): void; info(...a: any[]): void; table(d: any): void; debug(...a: any[]): void };
declare function prompt(): string | null; declare function input(): string | null;
declare function require(name: 'fs'): { readFileSync(fd: number | string, enc?: string): string };
declare var process: { stdout: { write(s: string): boolean }, argv: string[], env: Record<string, string | undefined>, exit(code?: number): never };
declare function setTimeout(f: (...a: any[]) => void, ms?: number, ...a: any[]): number;`;
const libDir = '/tmp/pk/ts/package/lib/';
const files = { 'main.ts': fs.readFileSync(file, 'utf8'), 'globals.d.ts': GLOBALS };
const options = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, strict: true, lib: ['lib.es2022.d.ts'], types: [], skipLibCheck: true, noImplicitReturns: true, noFallthroughCasesInSwitch: true };
let out = '';
const host = {
  getSourceFile: (n, lv) => { const t = files[n] ?? (fs.existsSync(libDir + n) ? fs.readFileSync(libDir + n, 'utf8') : undefined); return t === undefined ? undefined : ts.createSourceFile(n, t, lv, true); },
  getDefaultLibFileName: () => 'lib.es2022.d.ts', getDefaultLibLocation: () => '', writeFile: (n, t) => { if (n.endsWith('.js')) out = t; },
  getCurrentDirectory: () => '', getDirectories: () => [], fileExists: n => files[n] !== undefined || fs.existsSync(libDir + n),
  readFile: n => files[n] ?? fs.readFileSync(libDir + n, 'utf8'), getCanonicalFileName: n => n, useCaseSensitiveFileNames: () => true, getNewLine: () => '\n'
};
const prog = ts.createProgram(['main.ts', 'globals.d.ts'], options, host);
const diags = ts.getPreEmitDiagnostics(prog).filter(d => !d.file || d.file.fileName === 'main.ts');
prog.emit(prog.getSourceFile('main.ts'));
fs.writeFileSync(outFile, out.replace(/^export \{\};?\s*$/m, ''));
for (const d of diags) { const p = d.file ? d.file.getLineAndCharacterOfPosition(d.start) : { line: 0 }; console.error(`main.ts:${p.line + 1} TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`); }
process.exit(diags.some(d => d.category === 1) ? 1 : 0);

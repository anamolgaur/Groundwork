# Groundwork

An interactive programming course that runs entirely in the browser: theory,
quizzes, exams and a code editor whose programs are compiled and checked
against tests on the learner's own device. No accounts, no server, no ads and
no analytics. Progress is kept in the browser's localStorage and can be
exported and imported from the Progress dialog.

## What's in this folder

| Folder | What it is |
|---|---|
| `site/` | The finished website. Upload this folder as-is to any static host. |
| `src/` | The course text: one `.gw` file per track (lessons, quizzes, exercises, tests, model solutions). |
| `build/` | `build.py` turns `src/*.gw` into `site/content/*.js` and checks every model solution against its tests. Also the files used to build the C/C++ toolchain bundle. | `merge.py` folds a patch file of new material into a `.gw` source.

## Hosting the site

The site is plain static files, so any static host works.

**Vercel (from a GitHub repo):** push this folder to GitHub, import the repo at vercel.com/new, and set *Root Directory* to `site` (Framework preset: Other, no build command). Without that setting the site is served under `/site/` and the root address shows a 404.

**Netlify (drag and drop):** sign in at app.netlify.com, open *Sites*, and drag
the `site` folder onto the "Deploy manually" area. Netlify gives you a URL.

**GitHub Pages / Cloudflare Pages / any web server:** publish the contents of
`site/`. The largest file is 25,000,000 bytes, under Cloudflare Pages' 25 MiB
per-file limit.

**Locally:** run `python3 -m http.server` inside `site/` and open
http://localhost:8000. Opening `index.html` straight from disk won't work,
because browsers don't allow Web Workers from `file://` pages.

## How code runs

| Language | Runs with | First load |
|---|---|---|
| C, C++ | Clang/LLD 22 compiled to WebAssembly (YoWASP), with a custom C++ exception runtime | about 96 MB once, then cached in IndexedDB |
| Python | Pyodide 314.0.8 (CPython in WebAssembly) | about 13 MB once |
| JavaScript | the browser's engine, in a sandboxed worker | none |
| TypeScript | the official compiler 5.9.3 type-checks, then the JS runner runs it | about 4 MB once |
| Java, Rust | no in-browser runner yet: the editor offers a self-check, and Rust links to the official Rust Playground | none |

Everything under `site/vendor/` is third-party software, unmodified apart from
splitting and trimming: YoWASP Clang (LLVM licence, Apache-2.0 with LLVM
exceptions; YoWASP packaging ISC), Pyodide (MPL-2.0), TypeScript (Apache-2.0).
`site/vendor/clang/llvm-resources.tar` also contains `libeh.a`, built from LLVM's
libunwind and libc++abi sources (Apache-2.0 with LLVM exceptions), and our own
`bits/stdc++.h`. The fonts embedded in `fonts.css` (Sora, DM Sans, Geist Mono)
are under the SIL Open Font License.

If `site/vendor/` is missing, the workers fall back to loading the same
packages from the jsDelivr CDN (that's how the copy hosted on claude.ai
works). In that mode C++ exceptions (try/throw/catch) are unavailable.

## Editing the course

Each track is one text file in `src/`. The format is described at the top of
`build/build.py`. After editing:

```
python3 build/build.py src site/content --verify
```

`--verify` compiles and runs every model solution against every test with
gcc/g++ (with AddressSanitizer and UBSan), python3, node, javac/java and rustc,
and prints any failure. A test whose expected output is written as `?` is
filled in from the model solution. `--only <name>` limits the run to one file.

## Content

- Foundations: how computers, compilers and interpreters work (7 lessons, 1 exam)
- C: 28 lessons with 70 exercises (through trees, heaps, hashing, graphs and DP), 5 exams
- C++: 20 lessons with 54 exercises covering OOP, the STL, move semantics and modern C++, 4 exams (one is an OOP lab practice paper)
- DSA lab: 10 assessments x 3 tasks, C or C++
- OOP lab: 10 assessments x 3 tasks, C++
- Practice: 114 problems in the order of Striver's A2Z DSA sheet, each linked to
  the matching LeetCode problem. Statements, tests and solutions are our own.
  The list can be filtered by difficulty, topic and unsolved, or opened at a random
  unsolved problem.
- Settings: black, dim or light theme; accent colour (or the colour of the
  current language); six editor colour themes; editor font size and tab width.
  Saved in the browser, separately from progress.
- "Check yourself" questions inside every lesson (about four per lesson, 393 in all), graded as soon as you pick an answer
- Review page: quiz and exam questions answered wrong come back until answered
  right. Stored in the browser with the rest of the progress.
- Python: 13 lessons with 38 exercises, 3 exams
- JavaScript: 10 lessons with 27 exercises, 3 exams
- TypeScript: 7 lessons with 20 exercises, 3 exams (strict mode; type errors fail a check)
- Java: 10 lessons with 28 exercises, 3 exams (self-check: run with `java Main.java`, JDK 17+)
- Rust: 9 lessons with 25 exercises, 3 exams (self-check: `cargo run` or the Rust Playground)

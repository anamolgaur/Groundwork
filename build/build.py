#!/usr/bin/env python3
"""
build.py - turns the course sources (src/*.gw) into site/content/*.js and
checks every model solution against its tests with real toolchains.

Why a custom text format? Lesson text is full of `backticks`, quotes and
code. Writing it directly inside JavaScript strings means escaping all of
that by hand. The .gw format needs no escaping at all:

  === track <id>            starts a track; "key: value" lines follow
  === group <title>         starts a group (a heading inside the track)
  === lesson|exam|assessment|problem <id>
  --- body                  Markdown until the next --- or === line
  --- check [heading]       questions placed in the lesson text after that ## section
  --- quiz                  questions:   ? question
                                         ```lang (optional code) ```
                                         - wrong choice
                                         + right choice
                                         > why (explanation)
  --- exercise / --- task   starts a coding task; "key: value" lines follow
                            (title, langs, level, check, tags, timeout, link)
  --- prompt | starter <lang> | solution <lang> | hint | after
  --- test [hidden] [note]  input, a line "~~~", expected output
  --- walk                  one step of the step-by-step explanation;
                            an optional ~~~ fenced block is the step's code

Usage: python3 build.py SRC_DIR OUT_DIR [--verify] [--only TRACK]
"""
import json, os, re, subprocess, sys, tempfile, shutil, hashlib

def parse(path):
    lines = open(path, encoding='utf-8').read().split('\n')
    track = None; group = None; item = None; task = None
    sec = None; buf = []; sec_arg = ''
    def flush():
        nonlocal buf, sec, sec_arg
        if sec is None: buf = []; return
        text = '\n'.join(buf).strip('\n')
        tgt = task if task is not None else item if item is not None else track
        if sec == 'body': tgt['body'] = text
        elif sec == 'intro': track['intro'] = text
        elif sec == 'quiz': item['quiz'] = parse_quiz(text, path)
        # "--- check <heading>": questions shown INSIDE the lesson text, at the end of the
        # section that starts with "## <heading>" (or at the end of the text if no heading).
        elif sec == 'check':
            heads = [h.strip().lower() for h in re.findall(r'^## (.+)$', item.get('body', ''), re.M)]
            if sec_arg and sec_arg.strip().lower() not in heads:
                raise SystemExit(f'{path}: check in {item["id"]} names a heading that is not in the lesson: {sec_arg}')
            item.setdefault('checks', []).append({'after': sec_arg, 'qs': parse_quiz(text, path)})
        elif sec == 'prompt': task['prompt'] = text
        elif sec == 'teaser': task['teaser'] = text
        elif sec == 'after': tgt['after'] = text
        elif sec == 'hint': task.setdefault('hints', []).append(text)
        elif sec == 'starter':
            for l in sec_arg.split(): task.setdefault('starter', {})[l] = text + '\n'
        elif sec == 'solution':
            for l in sec_arg.split(): task.setdefault('solution', {})[l] = text + '\n'
        elif sec == 'test':
            if '\n~~~\n' in '\n' + text + '\n':
                parts = ('\n' + text + '\n').split('\n~~~\n', 1)
                tin, tout = parts[0][1:], parts[1].rstrip('\n')
            else: raise SystemExit(f'{path}: test without ~~~ in {item["id"]}')
            t = {'in': tin + ('\n' if tin and not tin.endswith('\n') else ''), 'out': tout}
            args = sec_arg.split(None, 1)
            if args and args[0] == 'hidden': t['hidden'] = True; args = args[1:]
            if args: t['note'] = args[0]
            task.setdefault('tests', []).append(t)
        elif sec == 'walk':
            m = re.search(r'\n?~~~\n(.*?)\n~~~', text, re.S)
            step = {'text': text[:m.start()].strip() if m else text}
            if m: step['code'] = m.group(1)
            task.setdefault('walk', []).append(step)
        elif sec == 'fields': pass
        else: raise SystemExit(f'{path}: unknown section {sec}')
        buf = []; sec = None
    def fields(obj, i):
        # consume key: value lines
        while i < len(lines) and not lines[i].startswith(('---', '===')):
            l = lines[i]
            m = re.match(r'^(\w+):\s?(.*)$', l)
            if m:
                k, v = m.group(1), m.group(2)
                if k == 'link':
                    lab, url = [x.strip() for x in v.split('|', 1)]
                    obj.setdefault('links', []).append({'label': lab, 'url': url})
                elif k == 'langs': obj[k] = v.split()
                elif k == 'tags': obj[k] = [x.strip() for x in v.split(',') if x.strip()]   # tags are comma-separated and may have spaces
                elif k in ('minutes', 'timeout'): obj[k] = int(v)
                else: obj[k] = v
            elif l.strip(): raise SystemExit(f'{path}:{i+1}: expected "key: value", got: {l}')
            i += 1
        return i
    i = 0
    while i < len(lines):
        l = lines[i]
        if l.startswith('=== '):
            flush(); task = None
            kind, _, rest = l[4:].partition(' ')
            rest = rest.strip()
            if kind == 'track':
                track = {'id': rest, 'groups': []}; group = None; item = None
                i = fields(track, i + 1); continue
            if kind == 'group':
                group = {'title': rest, 'items': []}; track['groups'].append(group); item = None
                i += 1; continue
            if kind in ('lesson', 'exam', 'assessment', 'problem'):
                if group is None: group = {'title': '', 'items': []}; track['groups'].append(group)
                item = {'type': kind, 'id': rest}
                group['items'].append(item)
                if kind == 'problem': task = item
                i = fields(item, i + 1); continue
            raise SystemExit(f'{path}:{i+1}: unknown block {kind}')
        if l.startswith('--- '):
            flush()
            name, _, arg = l[4:].partition(' ')
            if name in ('exercise', 'task'):
                task = {}
                # A lesson's first exercise is item['exercise']; any further
                # exercises go into item['tasks'] (course.js joins them).
                if name == 'exercise' and 'exercise' not in item: item['exercise'] = task
                else: item.setdefault('tasks', []).append(task)
                i = fields(task, i + 1); continue
            sec = name; sec_arg = arg.strip(); i += 1; continue
        buf.append(l); i += 1
    flush()
    return track

def parse_quiz(text, path):
    qs = []; cur = None; code = None; lang = 'text'
    for l in text.split('\n'):
        if code is not None:
            if l.startswith('```'): cur['code'] = '\n'.join(code); cur['lang'] = lang; code = None
            else: code.append(l)
            continue
        if l.startswith('? '):
            cur = {'q': l[2:], 'choices': []}; qs.append(cur)
        elif l.startswith('```'): code = []; lang = l[3:].strip() or 'text'
        elif l.startswith('- ') or l.startswith('+ '):
            if l[0] == '+': cur['answer'] = len(cur['choices'])
            cur['choices'].append(l[2:])
        elif l.startswith('> '): cur['why'] = (cur.get('why', '') + ' ' + l[2:]).strip()
        elif l.strip() and cur and not cur['choices']: cur['q'] += ' ' + l.strip()
        elif l.strip(): raise SystemExit(f'{path}: bad quiz line: {l}')
    for q in qs:
        if 'answer' not in q: raise SystemExit(f'{path}: quiz question without + answer: {q["q"]}')
    return qs

# ---------------------------------------------------------------- verify
def norm(s):
    s = s.replace('\r\n', '\n').replace('\r', '\n')
    return '\n'.join(l.rstrip(' \t') for l in s.split('\n')).rstrip('\n')

def compare(got, want, mode):
    if mode in ('tokens', 'float'):
        a, b = norm(got).split(), norm(want).split()
        if len(a) != len(b): return False
        for x, y in zip(a, b):
            if x == y: continue
            if mode == 'float':
                try:
                    if abs(float(x) - float(y)) <= 1e-6 * max(1, abs(float(y))): continue
                except ValueError: pass
            return False
        return True
    return norm(got) == norm(want)

JS_PRELUDE = r"""
const __fs = require('fs'); const __in = __fs.readFileSync(0, 'utf8'); const __rf = __fs.readFileSync.bind(__fs); __fs.readFileSync = (f, ...a) => (f === 0 || f === '/dev/stdin') ? __in : __rf(f, ...a);
const __lines = __in.split('\n'); if (__lines.length && __lines[__lines.length-1]==='') __lines.pop(); let __li = 0;
globalThis.prompt = globalThis.input = () => (__li < __lines.length ? __lines[__li++] : null);
"""
TS_DECL = "declare function prompt(): string | null; declare function input(): string | null;\n"

CACHE = {}
def build_cmd(lang, code, work):
    """Compile if needed; return the command that runs the program."""
    if lang == 'c':
        open(f'{work}/main.c', 'w').write(code)
        r = subprocess.run(['gcc', '-std=c17', '-O1', '-Wall', '-Wno-unused-result', '-fsanitize=undefined,address', '-o', f'{work}/a', f'{work}/main.c', '-lm'], capture_output=True, text=True)
        return ([f'{work}/a'], r)
    if lang == 'cpp':
        open(f'{work}/main.cpp', 'w').write(code)
        r = subprocess.run(['g++', '-std=c++17', '-O1', '-Wall', '-Wno-unused-result', '-fsanitize=undefined,address', '-o', f'{work}/a', f'{work}/main.cpp'], capture_output=True, text=True)
        return ([f'{work}/a'], r)
    if lang == 'python':
        open(f'{work}/main.py', 'w').write(code)
        r = subprocess.run(['python3', '-c', f'import ast;ast.parse(open("{work}/main.py").read())'], capture_output=True, text=True)
        return (['python3', f'{work}/main.py'], r)
    if lang == 'js':
        open(f'{work}/main.js', 'w').write(JS_PRELUDE + code)
        return (['node', f'{work}/main.js'], subprocess.CompletedProcess([], 0, '', ''))
    if lang == 'ts':
        open(f'{work}/main.ts', 'w').write(code)
        r = subprocess.run(['node', os.path.join(os.path.dirname(__file__), 'tscheck.mjs'), f'{work}/main.ts', f'{work}/main.js'], capture_output=True, text=True)
        js = open(f'{work}/main.js').read() if os.path.exists(f'{work}/main.js') else ''
        open(f'{work}/main.js', 'w').write(JS_PRELUDE + js)
        return (['node', f'{work}/main.js'], r)
    if lang == 'java':
        open(f'{work}/Main.java', 'w').write(code)
        r = subprocess.run(['javac', '--release', '17', '-d', work, f'{work}/Main.java'], capture_output=True, text=True)
        return (['java', '-cp', work, 'Main'], r)
    if lang == 'rust':
        open(f'{work}/main.rs', 'w').write(code)
        r = subprocess.run(['rustc', '-O', '--edition', '2021', '-o', f'{work}/a', f'{work}/main.rs'], capture_output=True, text=True)
        return ([f'{work}/a'], r)
    raise SystemExit('unknown lang ' + lang)

def verify(track):
    fails = 0; count = 0
    for g in track['groups']:
        for it in g['items']:
            tasks = []
            if it.get('exercise'): tasks.append(it['exercise'])
            tasks += it.get('tasks', [])
            if it['type'] == 'problem': tasks.append(it)
            for t in tasks:
                for lang, code in (t.get('solution') or {}).items():
                    work = tempfile.mkdtemp()
                    cmd, comp = build_cmd(lang, code, work)
                    if comp.returncode != 0 or (lang in ('c','cpp','ts') and 'warning' in (comp.stderr or '') and lang != 'ts'):
                        print(f'  COMPILE {"FAIL" if comp.returncode else "WARN"} {it["id"]} [{lang}]\n' + (comp.stderr or comp.stdout)[:1500])
                        if comp.returncode: fails += 1; shutil.rmtree(work); continue
                    for k, test in enumerate(t.get('tests', [])):
                        count += 1
                        try:
                            r = subprocess.run(cmd, input=test['in'], capture_output=True, text=True, timeout=10)
                            ok = r.returncode == 0 and compare(r.stdout, test['out'], t.get('check'))
                        except subprocess.TimeoutExpired:
                            r = None; ok = False
                        if not ok:
                            fails += 1
                            print(f'  FAIL {it["id"]} [{lang}] test {k+1}\n    in: {test["in"][:200]!r}\n    want: {test["out"][:300]!r}\n    got:  {(r.stdout if r else "TIMEOUT")[:300]!r}\n    err:  {(r.stderr if r else "")[:500]}')
                    shutil.rmtree(work)
    return fails, count

def fill_expected(track):
    """Tests whose expected output is written as "?" get it from the model
    solution (C++ preferred, then C, Python, others). Used for large or
    tricky cases where computing the answer by hand is error-prone."""
    for g in track['groups']:
        for it in g['items']:
            tasks = ([it['exercise']] if it.get('exercise') else []) + it.get('tasks', []) + ([it] if it['type'] == 'problem' else [])
            for t in tasks:
                todo = [x for x in t.get('tests', []) if x['out'].strip() == '?']
                if not todo: continue
                sol = t.get('solution', {})
                lang = next((l for l in ('cpp', 'c', 'python', 'java', 'rust', 'js') if l in sol), None)
                if not lang: raise SystemExit(f'{it["id"]}: "?" test but no solution')
                work = tempfile.mkdtemp()
                cmd, comp = build_cmd(lang, sol[lang], work)
                if comp.returncode: raise SystemExit(f'{it["id"]}: solution does not compile\n{comp.stderr}')
                for x in todo:
                    r = subprocess.run(cmd, input=x['in'], capture_output=True, text=True, timeout=20)
                    x['out'] = norm(r.stdout)
                shutil.rmtree(work)

def main():
    src, out = sys.argv[1], sys.argv[2]
    do_verify = '--verify' in sys.argv
    only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
    total_fail = 0
    for f in sorted(os.listdir(src)):
        if not f.endswith('.gw'): continue
        track = parse(os.path.join(src, f))
        name = f[:-3]
        fill_expected(track)
        # Stable output: the same source always produces the same file.
        js = ('/* Generated by build/build.py from src/%s - edit the .gw source, not this file. */\n' % f) + \
             'GW.addTrack(' + json.dumps(track, ensure_ascii=False, indent=0, separators=(',', ':')) + ');\n'
        open(os.path.join(out, name + '.js'), 'w', encoding='utf-8').write(js)
        n_items = sum(len(g['items']) for g in track['groups'])
        print(f'{f}: {n_items} items')
        if do_verify and (not only or only == name):
            fl, cnt = verify(track)
            print(f'  verified {cnt} test runs, {fl} failures')
            total_fail += fl
    if total_fail: sys.exit(1)

if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""
merge.py - folds a patch file of new course material into an existing .gw source.

Patch format (one or more blocks):
  @@@ file c.gw                 which source file to change (relative to src/)
  @@@ append-to <item-id>       the text that follows goes at the END of that item
                                (just before the next "=== " line), e.g. more exercises
  @@@ before <item-id>          the text that follows goes just before "=== <kind> <item-id>"
  @@@ end                       the text that follows goes at the end of the file

Usage: python3 merge.py SRC_DIR PATCH_FILE
"""
import re, sys

src_dir, patch = sys.argv[1], sys.argv[2]
blocks, cur = [], None
for line in open(patch, encoding='utf-8').read().split('\n'):
    if line.startswith('@@@ '):
        cur = {'cmd': line[4:].split(), 'text': []}
        blocks.append(cur)
    elif cur is not None:
        cur['text'].append(line)

target = None
for b in blocks:
    cmd = b['cmd']
    text = '\n'.join(b['text']).strip('\n') + '\n'
    if cmd[0] == 'file':
        target = f'{src_dir}/{cmd[1]}'
        continue
    lines = open(target, encoding='utf-8').read().split('\n')
    if cmd[0] == 'end':
        while lines and not lines[-1].strip(): lines.pop()
        lines += [''] + text.rstrip('\n').split('\n') + ['']
    else:
        item = cmd[1]
        idx = next((i for i, l in enumerate(lines) if re.match(rf'^=== \w+ {re.escape(item)}$', l)), None)
        if idx is None: raise SystemExit(f'{target}: no item {item}')
        if cmd[0] == 'before':
            pos = idx
        elif cmd[0] == 'append-to':
            pos = next((i for i in range(idx + 1, len(lines)) if lines[i].startswith('=== ')), len(lines))
            while pos > 0 and not lines[pos - 1].strip(): pos -= 1     # insert after the item's last text line
        else:
            raise SystemExit('unknown command ' + cmd[0])
        lines[pos:pos] = [''] + text.rstrip('\n').split('\n') + ([''] if cmd[0] == 'before' else [])
    open(target, 'w', encoding='utf-8').write('\n'.join(lines))
    print(f'{target}: {" ".join(cmd)}')

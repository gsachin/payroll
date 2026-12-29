#!/usr/bin/env python3
"""Completion gate. Run from the repository root: python3 handoff/tools/verify.py T24
It finds missing work. It cannot prove that code or tests are correct."""
import json, re, sys, pathlib, subprocess, os
ROOT = pathlib.Path(os.environ.get('REPO', '.'))
H = pathlib.Path(__file__).resolve().parent.parent
tasks = {t['id']: t for t in json.load(open(H/'tools/tasks.json'))}
ops = {}
# openapi.yaml is read without PyYAML so the gate has no dependencies
path = method = None
for line in open(H/'openapi.yaml'):
    if m := re.match(r'^  (/\S*):\s*$', line): path = m[1]
    elif m := re.match(r'^    (get|post|patch|delete|put):', line): method = m[1].upper()
    elif m := re.match(r'^      operationId: (\w+)', line): ops[m[1]] = (method, path)

def files(*globs):
    return [p for g in globs for p in ROOT.glob(g) if p.is_file() and 'node_modules' not in p.parts]
def text(ps): return '\n'.join(p.read_text(errors='ignore') for p in ps)

def check(tid):
    t, bad = tasks[tid], []
    for d in t['deps']:
        if not (ROOT/f'evidence/{d}.md').exists(): bad.append(f'dependency {d} has no evidence file')
    tests = files('tests/**/*.ts', 'tests/**/*.tsx', 'android/**/src/test/**/*.kt', 'android/**/src/androidTest/**/*.kt')
    body = text(tests)
    for s in t['tests']:
        if s.split()[0] not in body: bad.append(f'missing test {s}')
    for o in t['ops']:
        m, p = ops[o]
        f = ROOT/('src/app/api/mobile/v1' + re.sub(r'{(\w+)}', r'[\1]', p) + '/route.ts')
        if not f.exists(): bad.append(f'{o}: no route file {f}')
        elif not re.search(rf'export\s+(async\s+function|function|const)\s+{m}\b', f.read_text()): bad.append(f'{o}: {m} not exported')
        if not re.search(rf'\b{o}\b', body): bad.append(f'{o}: not referenced by any test')
    prod = files('src/server/**/*.ts', 'src/app/api/mobile/**/*.ts', 'android/**/src/main/**/*.kt')
    for p in prod:
        for n, line in enumerate(p.read_text(errors='ignore').splitlines(), 1):
            if re.search(r'\b(TODO|FIXME)\b|not implemented|NotImplemented|\bmock[A-Z_]\w*', line): bad.append(f'placeholder {p}:{n}')
    for p in tests:
        if re.search(r'\.(skip|only|todo)\(|@Ignore\b', p.read_text(errors='ignore')): bad.append(f'skipped or focused test in {p}')
    ev = ROOT/f'evidence/{tid}.md'
    if not ev.exists() or 'exit code: 0' not in ev.read_text(): bad.append(f'evidence/{tid}.md missing or has no "exit code: 0"')
    return bad

if __name__ == '__main__':
    ids = sys.argv[1:] or list(tasks)
    failed = 0
    for i in ids:
        b = check(i); failed += bool(b)
        print(i, 'FAIL' if b else 'PASS', tasks[i]['title'])
        if len(ids) == 1: print('\n'.join('  - '+x for x in b))
    sys.exit(1 if failed else 0)

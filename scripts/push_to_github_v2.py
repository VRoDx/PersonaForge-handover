#!/usr/bin/env python3
"""Push the complete PersonaForge tree to GitHub with a FRESH git history.

Resume-safe: if /tmp/pf_push_v2_done exists, skips re-init and force-push and
continues with remaining stages (already-committed stages are skipped).
Token comes from GH_TOKEN env; it is never written to disk or printed.
"""
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path('/home/z/my-project')
FLAG = Path('/tmp/pf_push_v2_done')
TOKEN = os.environ.get('GH_TOKEN', '')
if not TOKEN:
    print('ERROR: GH_TOKEN env var required')
    sys.exit(1)
API = 'https://api.github.com'


def api(path, method='GET', data=None):
    req = urllib.request.Request(
        API + path,
        data=json.dumps(data).encode() if data else None,
        headers={'Authorization': f'token {TOKEN}', 'Accept': 'application/vnd.github+json',
                 'User-Agent': 'personaforge-handover'},
        method=method)
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read().decode())
        except Exception:
            return {}


def run(args, check=True, quiet=False):
    r = subprocess.run(args, cwd=ROOT, capture_output=True, text=True)
    if r.returncode != 0 and not quiet:
        print('  cmd failed:', ' '.join(args[:4]), '|', (r.stderr or '').strip()[-300:])
    if check and r.returncode != 0:
        raise SystemExit(1)
    return r


def gb(*args):
    return run(args, check=False)


login = api('/user').get('login', '')
if not login:
    print('ERROR: token rejected (needs repo scope)')
    sys.exit(1)
print(f'GitHub account: {login}')

REPO = None
if not FLAG.exists():
    for name in ('PersonaForge', 'PersonaForge-handover', 'PersonaForge-studio-handover'):
        r = api('/user/repos', 'POST', {'name': name, 'private': True, 'has_wiki': False,
                'description': 'PersonaForge / Persona Studio handover: Minecraft persona-to-Java cosmetics conversion pipeline + real-client QA evidence + P1-P12 handoff docs'})
        if r.get('full_name'):
            REPO = r['full_name']
            break
    if not REPO:
        print('ERROR: repo creation failed (name taken or scope missing)')
        sys.exit(1)
    print(f'Repo: {REPO} (private)')
    # fresh history
    subprocess.run(['rm', '-rf', str(ROOT / '.git')], check=True)
    run(['git', 'init', '-q', '-b', 'main'])
    run(['git', 'config', 'user.name', login])
    run(['git', 'config', 'user.email', f'{login}@users.noreply.github.com'])
    run(['git', 'config', 'commit.gpgsign', 'false'])
    run(['git', 'config', 'http.postBuffer', '268435456'])
    run(['git', 'config', 'http.version', 'HTTP/1.1'])
    run(['git', 'config', 'credential.helper',
         '!f() { echo "username=x-access-token"; echo "password=$GH_TOKEN"; }; f'])
    run(['git', 'remote', 'add', 'origin', f'https://github.com/{REPO}.git'])
else:
    # resume: recover repo name from remote url
    cfg = (ROOT / '.git' / 'config').read_text()
    REPO = cfg.split('github.com/')[1].split('.git')[0].strip()
    print(f'Resume: repo {REPO}')

# ---- pre-flight: files GitHub hard-rejects ----
big = []
SKIPD = {'node_modules', '.git', 'skills', 'handover-split', 'libraries', 'cache', 'versions', '__pycache__'}
for dp, dn, fn in os.walk(ROOT):
    dn[:] = [d for d in dn if d not in SKIPD]
    for f in fn:
        p = Path(dp) / f
        try:
            if p.stat().st_size > 100 * 1024 * 1024:
                big.append(str(p))
        except OSError:
            pass
if big:
    print('WARN >100MB files found (must be excluded):')
    for p in big:
        print('  ', p)
    sys.exit(1)

# ---- build stage list (python-driven, no shell globs) ----
DL = ROOT / 'download'


def dirs_of(p):
    p = ROOT / p
    return sorted(d.name for d in p.iterdir() if d.is_dir()) if p.is_dir() else []


def bins(names, prefix, cap):
    """greedy first-fit-decreasing into size-capped bins"""
    items = []
    for n in names:
        s = 0
        for dp, dn, fn in os.walk(ROOT / prefix / n):
            for f in fn:
                try:
                    s += (Path(dp) / f).stat().st_size
                except OSError:
                    pass
        items.append((n, s))
    items.sort(key=lambda x: -x[1])
    out = []
    for n, s in items:
        for b in out:
            if b['size'] + s <= cap:
                b['names'].append(n)
                b['size'] += s
                break
        else:
            out.append({'names': [n], 'size': s})
    return [[f'{prefix}/{n}' for n in b['names']] for b in out]


stages = []
stages.append(('core: persona-studio source, scripts, handoff docs', [
    '.gitignore', 'HANDOFF', 'persona-studio', 'scripts', 'logs', 'tool-results',
    'download/HANDOFF.md', 'download/PROMPTS.md', 'download/README.md',
    'download/PersonaForge_Verification_Report.docx', 'download/regression-matrix']))
stages.append(('QA harness, reports, deliverable export zips', [
    'PersonaForge-qa', ':(exclude)PersonaForge-qa/qa/cosmetics',
    'download/PersonaForge-QA-Benchmark',
    ':(exclude)download/PersonaForge-QA-Benchmark/cosmetics',
    ':(exclude)download/PersonaForge-QA-Benchmark/oraxen-pack-regenerated',
    'download/reference_profiles', 'download/visual_comparison', 'download/visual-comparisons',
    'download/exports', 'download/persona-studio-exports-wing',
    'download/persona-nexo-1.21.4.zip', 'download/persona-oraxen-1.21.4.zip',
    'download/persona-itemsadder-1.21.4.zip', 'download/persona-hmccosmetics-1.21.4.zip',
    'download/persona-craftengine-1.21.4.zip']))
for i, grp in enumerate(bins(dirs_of('PersonaForge-qa/qa/cosmetics'), 'PersonaForge-qa/qa/cosmetics', 120 * 1024**2), 1):
    stages.append((f'primary QA evidence per-cosmetic chunk {i}', grp))
for i, grp in enumerate(bins(dirs_of('download/PersonaForge-QA-Benchmark/cosmetics'),
                             'download/PersonaForge-QA-Benchmark/cosmetics', 120 * 1024**2), 1):
    stages.append((f'benchmark captures per-cosmetic chunk {i}', grp))
stages.append(('regenerated packs, videos, sample exports', [
    'download/PersonaForge-QA-Benchmark/oraxen-pack-regenerated', 'download/videos',
    'download/six-seven-wings-animated', 'download/persona-studio-sample-exports']))
stages.append(('owner-supplied source material', ['upload']))
stages.append(('work directory', ['work']))
stages.append(('mc-test server configs/plugins/worlds (jars re-downloadable)',
               ['mc-test/server', 'mc-test/bot', 'mc-test/ia-supervisor-status.json']))
stages.append(('mc-test ItemsAdder server plugins + generated packs', ['mc-test/server-ia']))

CRED = ['-c', 'credential.helper=!f() { echo "username=x-access-token"; echo "password=$GH_TOKEN"; }; f']


def push(first=False):
    args = ['git'] + CRED + ['push'] + (['--force'] if first else []) + ['origin', 'main']
    for attempt in range(1, 6):
        r = gb(*args)
        if r.returncode == 0:
            return True
        print(f'  push attempt {attempt} failed: {(r.stderr or "").strip()[-200:]}')
        time.sleep(4)
    return False


first = True
for idx, (msg, paths) in enumerate(stages, 1):
    missing = [p for p in paths if not p.startswith(':') and not (ROOT / p).exists()]
    if missing:
        print(f'[{idx}/{len(stages)}] SKIP (missing on disk): {msg}: {missing}')
        continue
    r = gb('git', 'add', '-A', '--', *paths)
    if r.returncode != 0:
        print(f'[{idx}/{len(stages)}] ADD FAILED: {msg}')
        sys.exit(1)
    if gb('git', 'diff', '--cached', '--quiet').returncode == 0:
        print(f'[{idx}/{len(stages)}] already committed: {msg}')
        continue
    run(['git', 'commit', '-q', '-m', msg])
    ok = push(first)
    first = False
    print(f'[{idx}/{len(stages)}] {"pushed" if ok else "PUSH FAILED"}: {msg}')
    if not ok:
        FLAG.touch()
        sys.exit(1)

# catch-all so nothing on disk is left untracked
gb('git', 'add', '-A')
if gb('git', 'diff', '--cached', '--quiet').returncode != 0:
    run(['git', 'commit', '-q', '-m', 'remaining files'])
    push(False)
    print('[final] pushed: remaining files')

FLAG.touch()

# ---- verification ----
tracked = gb('git', 'ls-files').stdout.splitlines()
untracked = [l for l in gb('git', 'ls-files', '--others', '--exclude-standard').stdout.splitlines() if l.strip()]
head = gb('git', 'rev-parse', 'HEAD').stdout.strip()
remote = gb('git', 'ls-remote', 'origin', 'main').stdout.split()
info = api(f'/repos/{REPO}')
print('---- verification ----')
print(f'tracked files: {len(tracked)}')
print(f'untracked-not-ignored on disk: {len(untracked)}')
if untracked[:10]:
    print('  sample:', untracked[:10])
print(f'local HEAD: {head[:12]}')
print(f'remote main: {remote[0][:12] if remote else "NONE"}')
print(f'github size (KB, may lag): {info.get("size")}')
print(f'REPO_URL=https://github.com/{REPO}')

#!/usr/bin/env python3
"""Split the PersonaForge handover into downloadable zip parts (each <= ~88 MB).

Entries recreate the original project tree relative to /home/z/my-project, so
unzipping all parts into one folder restores the project (minus excludes):
node_modules/, .git/, .env, skills/, work/references (duplicated elsewhere).
"""
import hashlib
import os
import zipfile
from pathlib import Path

ROOT = Path('/home/z/my-project')
OUT = ROOT / 'download' / 'handover-split'
OUT.mkdir(parents=True, exist_ok=True)
CAP = 88 * 1024 * 1024  # soft cap per zip part

MEDIA_EXT = {'.png', '.jpg', '.jpeg', '.gif', '.mp4', '.webm', '.zip', '.jar',
             '.ogg', '.wav', '.webp', '.ico', '.ttf', '.otf', '.woff', '.woff2',
             '.pdf', '.docx', '.gz', '.tgz', '.7z', '.mp3'}


def collect(arc_prefix, fs_path, excludes=()):
    """Return list of (arcname, absolute_path) for one part spec."""
    base = ROOT / fs_path
    excl = [e.rstrip('/') for e in (excludes or [])]
    out = []
    if not base.exists():
        print(f'  WARN missing, skipped: {fs_path}')
        return out
    if base.is_file():
        return [(arc_prefix, base)]
    for dirpath, dirnames, filenames in os.walk(base):
        rel = os.path.relpath(dirpath, base)
        keep = []
        for d in sorted(dirnames):
            p = d if rel == '.' else f'{rel}/{d}'
            if not any(p == e or p.startswith(e + '/') for e in excl):
                keep.append(d)
        dirnames[:] = keep
        for f in sorted(filenames):
            p = f if rel == '.' else f'{rel}/{f}'
            if any(p == e or p.startswith(e + '/') for e in excl):
                continue
            out.append((f'{arc_prefix}/{p}', Path(dirpath) / f))
    return out


def build_units():
    units = []  # (label, files, raw_bytes)

    def unit(label, specs):
        files = []
        for arc, fs, excl in specs:
            files.extend(collect(arc, fs, excl))
        if files:
            size = sum(p.stat().st_size for _, p in files)
            units.append((label, files, size))
            print(f'  unit {label}: {len(files)} files, {size/1024/1024:.1f} MB')
        else:
            print(f'  unit {label}: EMPTY, skipped')

    print('Building units...')
    # --- 1. core code + docs ---
    unit('CORE_A_code', [
        ('persona-studio', 'persona-studio', ['node_modules', '.next', 'apps/server/data']),
        ('scripts', 'scripts', None),
        ('HANDOFF', 'HANDOFF', None),
        ('logs', 'logs', None),
        ('tool-results', 'tool-results', None),
    ])
    unit('CORE_B_docs_reports', [
        ('download/HANDOFF.md', 'download/HANDOFF.md', None),
        ('download/PROMPTS.md', 'download/PROMPTS.md', None),
        ('download/README.md', 'download/README.md', None),
        ('download/PersonaForge_Verification_Report.docx', 'download/PersonaForge_Verification_Report.docx', None),
        ('download/regression-matrix', 'download/regression-matrix', None),
        ('download/PersonaForge-QA-Benchmark', 'download/PersonaForge-QA-Benchmark',
         ['cosmetics', 'oraxen-pack-regenerated']),
        ('download/reference_profiles', 'download/reference_profiles', None),
        ('download/visual_comparison', 'download/visual_comparison', None),
        ('download/visual-comparisons', 'download/visual-comparisons', None),
        ('download/exports', 'download/exports', None),
        ('download/persona-studio-exports-wing', 'download/persona-studio-exports-wing', None),
        ('download/persona-nexo-1.21.4.zip', 'download/persona-nexo-1.21.4.zip', None),
        ('download/persona-oraxen-1.21.4.zip', 'download/persona-oraxen-1.21.4.zip', None),
        ('download/persona-itemsadder-1.21.4.zip', 'download/persona-itemsadder-1.21.4.zip', None),
        ('download/persona-hmccosmetics-1.21.4.zip', 'download/persona-hmccosmetics-1.21.4.zip', None),
        ('download/persona-craftengine-1.21.4.zip', 'download/persona-craftengine-1.21.4.zip', None),
        ('PersonaForge-qa', 'PersonaForge-qa', ['qa/cosmetics']),
        ('work/exports', 'work/exports', None),
    ])
    # --- 2. per-cosmetic QA evidence (29 dirs, primary store) ---
    qa_cos = ROOT / 'PersonaForge-qa' / 'qa' / 'cosmetics'
    if qa_cos.is_dir():
        for d in sorted(qa_cos.iterdir()):
            if d.is_dir():
                unit(f'QA_{d.name}', [(f'PersonaForge-qa/qa/cosmetics/{d.name}', f'PersonaForge-qa/qa/cosmetics/{d.name}', None)])
    # --- 3. benchmark captures per cosmetic (secondary store) ---
    bench_cos = ROOT / 'download' / 'PersonaForge-QA-Benchmark' / 'cosmetics'
    if bench_cos.is_dir():
        for d in sorted(bench_cos.iterdir()):
            if d.is_dir():
                unit(f'BENCH_{d.name}', [(f'download/PersonaForge-QA-Benchmark/cosmetics/{d.name}', f'download/PersonaForge-QA-Benchmark/cosmetics/{d.name}', None)])
    # --- 4. media & regenerated packs ---
    unit('MEDIA_packs_videos', [
        ('download/PersonaForge-QA-Benchmark/oraxen-pack-regenerated',
         'download/PersonaForge-QA-Benchmark/oraxen-pack-regenerated', None),
        ('download/videos', 'download/videos', None),
        ('download/six-seven-wings-animated', 'download/six-seven-wings-animated', None),
    ])
    unit('MEDIA_sample_exports', [
        ('download/persona-studio-sample-exports', 'download/persona-studio-sample-exports', None),
    ])
    # --- 5. owner-supplied sources ---
    unit('UPLOAD_sources', [('upload', 'upload', None)])
    # --- 6. minecraft test env ---
    unit('MCTEST_server', [
        ('mc-test/server', 'mc-test/server',
         ['libraries', 'cache', 'versions', 'paper-1.21.11.jar']),
        ('mc-test/bot', 'mc-test/bot', None),
        ('mc-test/ia-supervisor-status.json', 'mc-test/ia-supervisor-status.json', None),
    ])
    unit('MCTEST_itemsadder', [('mc-test/server-ia', 'mc-test/server-ia', None)])
    return units


def pack(units):
    chunks = []  # list of (labels, files)
    cur_files, cur_labels, cur_size = [], [], 0
    for label, files, size in units:
        if cur_files and cur_size + size > CAP:
            chunks.append((cur_labels, cur_files))
            cur_files, cur_labels, cur_size = [], [], 0
        cur_files.extend(files)
        cur_labels.append(label)
        cur_size += size
        if size > CAP:
            print(f'  NOTE: unit {label} alone exceeds cap ({size/1024/1024:.0f} MB)')
    if cur_files:
        chunks.append((cur_labels, cur_files))
    return chunks


def slugify(labels):
    words = []
    for l in labels[:3]:
        words.append(l.split('_')[0])
    s = '_'.join(dict.fromkeys(words))
    return s[:40] or 'PART'


def main():
    units = build_units()
    chunks = pack(units)
    total = 0
    manifest = ['# PersonaForge Handover — split package manifest',
                '',
                'Restore the full project tree (unzip ALL parts into one folder):',
                '```bash',
                'mkdir PersonaForge && cd PersonaForge',
                'for f in /path/to/PersonaForge_Handover_Part*.zip; do unzip -q "$f"; done',
                '```',
                '',
                'Excluded everywhere: `node_modules/` (run `npm install` inside persona-studio/),',
                '`.git/`, `.env` (contains DATABASE_URL credentials), `skills/` (agent-internal),',
                '`mc-test/server/{paper-1.21.11.jar,libraries,cache,versions}` (re-downloadable via PaperMC),',
                '`work/references/` (29 persona ZIPs + GIFs duplicated in',
                '`download/PersonaForge-QA-Benchmark/cosmetics/<slug>/original/` and `upload/cosmetics.zip`).',
                '',
                'Watchdog scheduler Job 527080 was stopped at the owner request on 2026-12-17 (see HANDOFF.md section 4).',
                '',
                '| Part | Zip | Units | Files | Size | SHA256 |',
                '|---|---|---|---|---|---|']
    for i, (labels, files) in enumerate(chunks, 1):
        name = f'PersonaForge_Handover_Part{i:02d}_{slugify(labels)}.zip'
        path = OUT / name
        with zipfile.ZipFile(path, 'w', allowZip64=True) as z:
            for arc, p in files:
                ext = p.suffix.lower()
                ctype = zipfile.ZIP_STORED if ext in MEDIA_EXT else zipfile.ZIP_DEFLATED
                z.write(p, arc, compress_type=ctype)
            inner = ['PersonaForge handover part', f'Parts total: {len(chunks)}',
                     'Units in this part: ' + ', '.join(labels), '',
                     'Unzip ALL parts into one folder to restore the project tree.', '']
            z.writestr('MANIFEST_PART.txt', '\n'.join(inner))
        sz = path.stat().st_size
        total += sz
        h = hashlib.sha256(path.read_bytes()).hexdigest()
        n = sum(1 for _ in zipfile.ZipFile(path).namelist())
        print(f'  {name}: {sz/1024/1024:.1f} MB, {n} entries')
        manifest.append(f'| {i:02d} | `{name}` | {", ".join(labels)} | {n} | {sz/1024/1024:.1f} MB | `{h[:16]}` |')
    manifest.append('')
    manifest.append(f'Total: {len(chunks)} parts, {total/1024/1024:.0f} MB.')
    (OUT / 'MANIFEST.md').write_text('\n'.join(manifest), encoding='utf-8')
    print(f'DONE: {len(chunks)} parts, {total/1024/1024:.0f} MB raw zip total')


if __name__ == '__main__':
    main()

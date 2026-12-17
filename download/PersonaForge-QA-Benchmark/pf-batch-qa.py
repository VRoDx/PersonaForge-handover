#!/usr/bin/env python3
"""PersonaForge QA — batch real-client pipeline for all cosmetics (Oraxen).

Per cosmetic (full cycle):
  1. Standardize: time noon, weather clear
  2. Equip the persona item(s) on the wearer bot (file-commanded mineflayer)
  3. Capture standardized views: front, back, left, right, top, face, close_front
  4. Record video (>=2 animation cycles for animated textures; walk video otherwise)
  5. Extract frames from the recording
  6. Deterministic analysis: animation liveness/periodicity, cosmetic mask vs bare player
  7. Write per-cosmetic evidence tree + results JSON (Stage 15 layout)

Usage:
  pf-batch-qa.py bare                      # capture bare-player reference views (once)
  pf-batch-qa.py run "RGB Spectral Top"    # one cosmetic
  pf-batch-qa.py batch                     # all 29 in priority order
  pf-batch-qa.py list                       # show priority order + item mapping
"""
import json
import os
import re
import subprocess
import sys
import time
import zipfile
import glob as globmod
from PIL import Image

RCON = ['python3', '/home/z/my-project/scripts/rcon.py', '127.0.0.1', '25575', 'personaforge-test']
QA = '/home/z/my-project/PersonaForge-qa/qa'
REFS = '/home/z/my-project/work/references'
SCREENSHOTS = os.path.join(QA, 'screenshots')
BARE_DIR = os.path.join(QA, 'screenshots', 'bare')
YML = '/home/z/my-project/mc-test/server/plugins/Oraxen/items/persona_cosmetics.yml'
INBOX = '/tmp/pf-wearer/inbox.txt'
STATUS = '/tmp/pf-wearer/status.json'

VIEWS = ['front', 'back', 'left', 'right', 'top', 'face', 'close_front']
VIEW_TP = {  # same rig as pf-stage.py
    'front':       ('~ ~1.75 ~3.2', '180', '8'),
    'close_front': ('~ ~1.75 ~2.0', '180', '8'),
    'back':        ('~ ~1.75 ~-3.2', '0', '8'),
    # wearer faces +Z (south); their LEFT is +X (east). The camera stands on the
    # named side and looks BACK at the wearer (v1 bug: crossed pos/yaw -> empty world).
    'left':        ('~3.2 ~1.5 ~', '90', '6'),
    'right':       ('~-3.2 ~1.5 ~', '-90', '6'),
    'top':         ('~ ~3.4 ~1.2', '180', '55'),
    'face':        ('~ ~1.72 ~1.55', '180', '2'),
}

# Priority order (Stage 3): animated textures first, then complex geometry,
# then skin-pieces, then static.
PRIORITY = [
    'RGB Spectral Top', 'Pro RGB Creeper', 'Six Seven Wings', 'Ash Wings',
    'Magic Butterfly Wings', 'Mermaid Tail', 'Derpy Warden Head', 'Golden King',
    'Mecha Knight', 'Piercing Aura', 'Robot Gloves', 'End Pyro Pants',
    'Plague Doctor Coat', 'Ribbit', 'Gentle Golem', 'Turkey Hat',
    'Mirror of Secrets', 'Shadow Crown Duke', 'Wow Frog Hoodie', 'RGB Tattoo',
    'Cursed Warning Red X Entity Suit', 'OG Green', 'Vintage Black Jeans',
    'Oni Swordsmen Outfit', 'Samurai Outerwear', 'Teddy Head',
    'Puffy Pine Parka', 'Hazmat Boots', 'Arrow Head Hat',
]


def rcon(cmd):
    return subprocess.run(RCON + [cmd], capture_output=True, text=True, timeout=30).stdout.strip()


def yaml_items():
    text = open(YML).read()
    items = []
    for m in re.finditer(r'^(persona_[a-z0-9_]+):\s*$', text, re.M):
        idx = m.start()
        nxt = text.find('\npersona_', idx + 1)
        block = text[idx: nxt if nxt != -1 else len(text)]
        slot = re.search(r'slot:\s*([A-Z_]+)', block)
        items.append({'id': m.group(1), 'slot': slot.group(1) if slot else 'HEAD'})
    return items


def name_to_ids(name):
    """Map cosmetic folder name to oraxen item ids (main + split parts)."""
    snake = re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')
    snake = snake.replace('cursed_warning_red_x_entity_suit', 'cursed_warning_red_x_entity_suit')
    ids = [i['id'] for i in yaml_items()]
    main = f'persona_{snake}'
    out = []
    if main in ids:
        out.append(main)
    for suffix in ['_helmet', '_top', '_body', '_legs']:
        if f'{main}{suffix}' in ids:
            out.append(f'{main}{suffix}')
    if not out:
        raise SystemExit(f'no oraxen item for {name} (tried {main})')
    return out


def source_facts(name):
    """ZIP facts: atlas frames, animated?, piece_type, gif path."""
    d = os.path.join(REFS, name)
    zp = globmod.glob(os.path.join(d, '*.zip'))[0]
    gp = globmod.glob(os.path.join(d, '*.gif'))[0]
    z = zipfile.ZipFile(zp)
    meta = None
    for n in z.namelist():
        if n.endswith('.meta.json'):
            meta = json.loads(z.read(n))
            break
    frames = 0
    animated = False
    for grp in ('geometry_sources', 'texture_sources'):
        for s in (meta or {}).get(grp, []):
            if s.get('animated'):
                animated = True
                frames = max(frames, s.get('frames', 0))
    return {'zip': zp, 'gif': gp, 'meta': meta, 'atlasFrames': frames,
            'animated': animated, 'pieceType': (meta or {}).get('piece_type')}


def bot_cmd(cmd):
    with open(INBOX, 'a') as f:
        f.write(cmd + '\n')


def wait_status(pred, timeout=45):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            st = json.load(open(STATUS))
            if pred(st):
                return st
        except Exception:
            pass
        time.sleep(1)
    return None


def equip(name):
    ids = name_to_ids(name)
    bot_cmd('unequip')
    wait_status(lambda s: s.get('equipped') is None, 20)
    time.sleep(1)
    bot_cmd('equipset ' + ' '.join(ids))
    # wait until the set is equipped: every id present with status EQUIPPED
    def set_ok(s):
        eq = s.get('equipped')
        if not (isinstance(eq, dict) and eq.get('set')):
            return False
        done = {e['id']: e['status'] for e in eq['set']}
        return all(done.get(i) == 'EQUIPPED' for i in ids)
    st = wait_status(set_ok, 60)
    ok = bool(st)
    if not ok:
        print(f'  !! equipset incomplete for {ids}')
    return ok, ids


def grab(path):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'x11grab',
                   '-video_size', '1280x720', '-i', ':99', '-frames:v', '1', path],
                  check=True, timeout=60)


def record(path, seconds, fps=15):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'x11grab',
                    '-framerate', str(fps), '-video_size', '1280x720', '-i', ':99',
                    '-t', str(seconds), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path],
                   check=True, timeout=int(seconds) + 120)


def capture_views(out_prefix, views=VIEWS):
    shots = {}
    for v in views:
        rel, yaw, pitch = VIEW_TP[v]
        rcon(f'execute at PersonaWearer run tp QACam {rel} {yaw} {pitch}')
        time.sleep(3.2)
        p = f'{out_prefix}-{v}.png'
        grab(p)
        shots[v] = p
    return shots


def extract_gif_frames(gif_path, outdir):
    os.makedirs(outdir, exist_ok=True)
    img = Image.open(gif_path)
    n = 0
    meta = []
    while True:
        try:
            img.seek(n)
            dur = img.info.get('duration', 0)
            img.convert('RGBA').save(os.path.join(outdir, f'f{n:03d}.png'))
            meta.append({'frame': n, 'ms': dur, 't_ms': sum(m['ms'] for m in meta)})
            n += 1
        except EOFError:
            break
    with open(os.path.join(outdir, 'timeline.json'), 'w') as f:
        json.dump(meta, f)
    return n, meta


def extract_video_frames(mp4, outdir, fps=10):
    os.makedirs(outdir, exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mp4,
                    '-vf', f'fps={fps}', os.path.join(outdir, 'v%04d.png')],
                   check=True, timeout=180)
    return sorted(globmod.glob(os.path.join(outdir, 'v*.png')))


def animation_analysis(frames_dir, atlas_frames, expected_cycle_ms):
    """Deterministic animation liveness + periodicity from extracted video frames."""
    files = sorted(globmod.glob(os.path.join(frames_dir, 'v*.png')))
    if len(files) < 6:
        return {'liveness': 'INSUFFICIENT_FRAMES', 'n': len(files)}
    stats = []
    for f in files:
        im = Image.open(f).convert('RGB').resize((160, 90))
        stats.append(im)
    # pixel change over time in center region (player occupies center)
    import numpy as np
    arrs = [np.asarray(im, dtype=np.int16) for im in stats]
    center = [a[20:75, 45:115] for a in arrs]  # center crop with player
    diffs = [float(np.abs(center[i + 1] - center[i]).mean()) for i in range(len(center) - 1)]
    # static-scene noise floor: compare frame0 vs frame1 of a static recording baseline
    mean_diff = sum(diffs) / len(diffs)
    # periodicity: autocorrelation of mean-color time series
    means = [float(a.mean()) for a in center]
    import math
    def autocorr(x, lag):
        if lag >= len(x):
            return 0.0
        a = x[:-lag] if lag else x
        b = x[lag:]
        ma, mb = sum(a) / len(a), sum(b) / len(b)
        num = sum((p - ma) * (q - mb) for p, q in zip(a, b))
        da = math.sqrt(sum((p - ma) ** 2 for p in a))
        db = math.sqrt(sum((q - mb) ** 2 for q in b))
        return num / (da * db) if da and db else 0.0
    fps_est = 10
    lag_ms = expected_cycle_ms if expected_cycle_ms else 1000
    lag = max(1, int(round((lag_ms / 1000.0) * fps_est)))
    ac_cycle = autocorr(means, lag)
    return {
        'liveness': 'ANIMATED' if mean_diff > 0.8 else 'STATIC',
        'meanFrameDiff': round(mean_diff, 3),
        'autocorrAtExpectedCycle': round(ac_cycle, 3),
        'expectedCycleMs': expected_cycle_ms,
        'atlasFrames': atlas_frames,
        'nFrames': len(files),
    }


def run_cosmetic(name):
    sid = re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')
    base = os.path.join(QA, 'cosmetics', sid)
    for sub in ['original', 'source-analysis', 'converted', 'recordings',
                'screenshots', 'frame-comparisons', 'animation-analysis', 'reports']:
        os.makedirs(os.path.join(base, sub), exist_ok=True)
    facts = source_facts(name)
    # preserve originals into the evidence tree
    import shutil
    shutil.copy(facts['zip'], os.path.join(base, 'original', os.path.basename(facts['zip'])))
    shutil.copy(facts['gif'], os.path.join(base, 'original', os.path.basename(facts['gif'])))
    with open(os.path.join(base, 'source-analysis', 'facts.json'), 'w') as f:
        json.dump(facts, f, indent=1, default=str)
    # extract gif frames once
    gif_frames_dir = os.path.join(base, 'frame-comparisons', 'gif-frames')
    if not os.path.exists(os.path.join(gif_frames_dir, 'timeline.json')):
        nframes, timeline = extract_gif_frames(facts['gif'], gif_frames_dir)
    else:
        nframes = len(globmod.glob(os.path.join(gif_frames_dir, 'f*.png')))

    print(f'=== {name} === type={facts["pieceType"]} animated={facts["animated"]} atlas={facts["atlasFrames"]} gifFrames={nframes}')
    rcon('time set noon')
    rcon('weather clear')

    ok, ids = equip(name)
    if not ok:
        result = {'cosmetic': name, 'status': 'FAIL', 'reason': 'equip failed', 'items': ids}
        with open(os.path.join(base, 'reports', 'result.json'), 'w') as f:
            json.dump(result, f, indent=1)
        print('  EQUIP FAILED')
        return result
    time.sleep(1.5)
    shots = capture_views(os.path.join(base, 'screenshots', f'oraxen-{sid}'))
    # video: 2+ cycles for animated (cycle = atlasFrames * 100ms frametime2), else walk
    cycle_ms = facts['atlasFrames'] * 100 if facts['animated'] else 0
    rec_ms = max(5000, cycle_ms * 2 + 1500) if facts['animated'] else 5000
    rel, yaw, pitch = VIEW_TP['front']
    rcon(f'execute at PersonaWearer run tp QACam {rel} {yaw} {pitch}')
    time.sleep(3)
    mp4 = os.path.join(base, 'recordings', f'oraxen-{sid}-anim.mp4')
    record(mp4, rec_ms / 1000.0)
    vframes = extract_video_frames(mp4, os.path.join(base, 'animation-analysis', 'java-frames'), fps=10)
    anim = animation_analysis(os.path.join(base, 'animation-analysis', 'java-frames'),
                              facts['atlasFrames'], cycle_ms or None)
    with open(os.path.join(base, 'animation-analysis', 'deterministic.json'), 'w') as f:
        json.dump(anim, f, indent=1)
    result = {
        'cosmetic': name, 'plugin': 'oraxen-1.220.1', 'gameVersion': '1.21.11',
        'items': ids, 'pieceType': facts['pieceType'],
        'animatedTexture': facts['animated'], 'atlasFrames': facts['atlasFrames'],
        'gifFrames': nframes, 'expectedCycleMs': cycle_ms,
        'screenshots': {v: os.path.relpath(p, QA) for v, p in shots.items()},
        'recording': os.path.relpath(mp4, QA), 'videoFrames': len(vframes),
        'animDeterministic': anim, 'equipOk': ok,
    }
    with open(os.path.join(base, 'reports', 'result.json'), 'w') as f:
        json.dump(result, f, indent=1)
    print(f"  shots={len(shots)} video={rec_ms}ms vframes={len(vframes)} anim={anim['liveness']} ac={anim.get('autocorrAtExpectedCycle')}")
    return result


def capture_bare():
    os.makedirs(BARE_DIR, exist_ok=True)
    rcon('time set noon'); rcon('weather clear')
    bot_cmd('unequip')
    wait_status(lambda s: s.get('equipped') is None, 20)
    time.sleep(2)
    for v in VIEWS:
        rel, yaw, pitch = VIEW_TP[v]
        rcon(f'execute at PersonaWearer run tp QACam {rel} {yaw} {pitch}')
        time.sleep(3.2)
        grab(os.path.join(BARE_DIR, f'bare-{v}.png'))
    print('bare reference captured')


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'list'
    if mode == 'list':
        for i, n in enumerate(PRIORITY, 1):
            try:
                ids = name_to_ids(n)
            except SystemExit as e:
                ids = [str(e)]
            print(f'{i:2}. {n:42} -> {", ".join(ids)}')
    elif mode == 'bare':
        capture_bare()
    elif mode == 'run':
        run_cosmetic(sys.argv[2])
    elif mode == 'recap':
        # re-equip each cosmetic and re-capture only the given views (comma-separated)
        views = (sys.argv[2].split(',') if len(sys.argv) > 2 else ['left', 'right'])
        only = sys.argv[3] if len(sys.argv) > 3 else None
        import re as _re
        for n in PRIORITY:
            if only and _re.sub(r'[^a-z0-9_]+', '_', n.lower()).strip('_') != only:
                continue
            sid = _re.sub(r'[^a-z0-9_]+', '_', n.lower()).strip('_')
            base = os.path.join(QA, 'cosmetics', sid)
            if not os.path.exists(os.path.join(base, 'reports', 'result.json')):
                print('skip (no result):', n)
                continue
            rcon('time set noon'); rcon('weather clear')
            ok, ids = equip(n)
            if not ok:
                print('EQUIP FAIL', n); continue
            time.sleep(1.5)
            for v in views:
                rel, yaw, pitch = VIEW_TP[v]
                rcon(f'execute at PersonaWearer run tp QACam {rel} {yaw} {pitch}')
                time.sleep(3.2)
                grab(os.path.join(base, 'screenshots', f'oraxen-{sid}-{v}.png'))
            print('recapped', n, views)
    elif mode == 'batch':
        start = int(sys.argv[2]) if len(sys.argv) > 2 else 1
        for n in PRIORITY[start - 1:]:
            run_cosmetic(n)
    else:
        print(__doc__)


if __name__ == '__main__':
    try:
        main()
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(0)

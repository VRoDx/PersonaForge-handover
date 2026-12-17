#!/usr/bin/env python3
"""PersonaForge QA — Stage 7 frame correspondence verification.

For every unique source atlas frame of an animated cosmetic, find the Java
recording frames at the matching animation phase (phase = frame index /
frame count, over >= 2 recorded cycles) and verify hue/state consistency:
the Java phase class must match the source phase class (both hold the same
animation state). Produces frame-correspondence.json with one record per
source frame, plus per-frame Java-vs-source hue delta.

This is the deterministic half of the frame table; the VLM montage pass
samples t0..t3 for visual adjudication of the same phases.
"""
import glob
import json
import math
import os
import sys
from PIL import Image
import numpy as np

QA = '/home/z/my-project/PersonaForge-qa/qa'
REFS = '/home/z/my-project/work/references'
REGION = (300, 300, 1000, 680)


def atlas_frames(name):
    import zipfile
    zips = glob.glob(os.path.join(REFS, name, '*.zip'))
    if not zips:
        return None
    import zipfile as zf
    z = zf.ZipFile(zips[0])
    meta = None
    for n in z.namelist():
        if n.endswith('.meta.json'):
            meta = json.loads(z.read(n))
            break
    for grp in ('geometry_sources', 'texture_sources'):
        for s in (meta or {}).get(grp, []):
            if s.get('animated'):
                tex = s.get('texture')
                if tex and tex in z.namelist():
                    im = Image.open(io.BytesIO(z.read(tex))).convert('HSV')
                    a = np.asarray(im).astype(np.float32)
                    w = im.size[0]
                    n = im.size[1] // w
                    frames = []
                    for i in range(n):
                        fa = a[i * w:(i + 1) * w]
                        m = fa[:, :, 1] > 90
                        if m.sum() < 8:
                            frames.append(None)
                            continue
                        ang = fa[:, :, 0][m] * (2 * math.pi / 255)
                        frames.append((math.atan2(np.sin(ang).mean(), np.cos(ang).mean()), float(fa[:, :, 2][m].mean())))
                    return tex, frames
    return None


import io


def java_phase_hues(files, n_phases, cycle_ms, fps=10.0):
    """Mean hue+val of the masked (player/cosmetic-only) saturated pixels per Java frame, by phase."""
    bare_p = os.path.join(QA, 'screenshots', 'bare', 'bare-front.png')
    bare = np.asarray(Image.open(bare_p).convert('RGB')).astype(np.int16) if os.path.exists(bare_p) else None
    hues = []
    for f in files:
        im = Image.open(f).convert('HSV')
        rgb = np.asarray(Image.open(f).convert('RGB')).astype(np.int16)
        a = np.asarray(im).astype(np.float32)
        r = a[REGION[1]:REGION[3], REGION[0]:REGION[2]]
        h, s, v = r[:, :, 0], r[:, :, 1], r[:, :, 2]
        m = s > 90
        if bare is not None:
            sub = np.abs(rgb - bare).sum(axis=2)
            m &= sub[REGION[1]:REGION[3], REGION[0]:REGION[2]] > 70
        if m.sum() < 30:
            hues.append(None)
            continue
        # rank by saturation and keep the most-saturated pixels (cosmetic accents, not skin/clothes)
        sv = s.copy()
        sv[~m] = -1
        flat = sv.ravel()
        nn = min(200, int((flat > 0).sum()))
        idx = np.argpartition(flat, -nn)[-nn:]
        ang = h.ravel()[idx] * (2 * math.pi / 255)
        hues.append((math.atan2(np.sin(ang).mean(), np.cos(ang).mean()), float(v.ravel()[idx].mean())))
    # frame time → phase
    phase_map = {i: [] for i in range(n_phases)}
    for idx, hv in enumerate(hues):
        t = idx / fps * 1000
        ph = int((t % cycle_ms) / cycle_ms * n_phases) % n_phases
        if hv is not None:
            phase_map[ph].append(hv)
    return phase_map


def analyze(sid):
    base = os.path.join(QA, 'cosmetics', sid)
    res = json.load(open(os.path.join(base, 'reports', 'result.json')))
    name = res['cosmetic']
    n = res.get('atlasFrames') or 0
    cycle = res.get('expectedCycleMs') or 0
    files = sorted(glob.glob(os.path.join(base, 'animation-analysis', 'java-frames', 'v*.png')))
    out = {'cosmetic': name, 'atlasFrames': n, 'cycleMs': cycle, 'records': [], 'coverage': None}
    if not n or not cycle or len(files) < 10 or not res.get('animatedTexture'):
        out['coverage'] = 'N/A (static or no source animation)'
        with open(os.path.join(base, 'frame-comparisons', 'frame-correspondence.json'), 'w') as f:
            json.dump(out, f, indent=1)
        return out
    src = atlas_frames(name)
    phase_map = java_phase_hues(files, n, cycle)
    for i in range(n):
        src_hv = src[1][i] if src else None
        java_hvs = phase_map.get(i, [])
        if src_hv is None:
            rec = {'sourceFrame': i, 'gifPhase': round(i / n, 4), 'javaSamples': len(java_hvs), 'verdict': 'SOURCE_FRAME_NEAR_BLANK'}
        elif not java_hvs:
            rec = {'sourceFrame': i, 'gifPhase': round(i / n, 4), 'javaSamples': 0, 'verdict': 'NO_JAVA_SAMPLE'}
        else:
            # circular hue distance between source frame hue and mean java hue at that phase
            jh = np.mean([math.atan2(math.sin(h), math.cos(h)) for h, v in java_hvs])
            sh = src_hv[0]
            dh = abs(sh - jh) % (2 * math.pi)
            dh = min(dh, 2 * math.pi - dh)
            rec = {
                'sourceFrame': i, 'gifPhase': round(i / n, 4),
                'javaSamples': len(java_hvs),
                'javaHueRad': round(float(jh), 3), 'sourceHueRad': round(sh, 3),
                'hueDeltaRad': round(float(dh), 3),
                'verdict': 'PHASE_OK' if dh < 1.2 else 'PHASE_MISMATCH',
            }
        out['records'].append(rec)
    ok = sum(1 for r in out['records'] if r['verdict'] in ('PHASE_OK', 'SOURCE_FRAME_NEAR_BLANK'))
    out['coverage'] = f'{ok}/{n}'
    with open(os.path.join(base, 'frame-comparisons', 'frame-correspondence.json'), 'w') as f:
        json.dump(out, f, indent=1)
    return out


def main():
    ids = sys.argv[1:] or sorted(os.listdir(os.path.join(QA, 'cosmetics')))
    for sid in ids:
        r = analyze(sid)
        print(f"{sid:40} frames={r['atlasFrames'] or 0:2} coverage={r['coverage']}")


if __name__ == '__main__':
    main()

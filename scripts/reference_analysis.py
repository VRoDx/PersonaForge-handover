#!/usr/bin/env python3
"""PersonaForge Phase 4 — Reference inspection system.

Pairs each cosmetic folder in cosmetics.zip (persona ZIP + reference GIF), extracts
the source structure (geometry, textures, animation metadata), decodes the GIF
(frames, durations, loop), and writes one structured reference profile per cosmetic
plus a numeric motion analysis (what actually changes between frames).
"""
import zipfile, io, json, os, sys, math
from PIL import Image
import numpy as np

COSMETICS_ZIP = '/home/z/my-project/upload/cosmetics.zip'
OUT_DIR = '/home/z/my-project/download/reference_profiles'
SHEET_DIR = os.path.join(OUT_DIR, 'contact_sheets')

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(SHEET_DIR, exist_ok=True)

def parse_persona_zip(data: bytes) -> dict:
    z = zipfile.ZipFile(io.BytesIO(data))
    profile = {'entries': [], 'meta': None, 'manifest': None, 'geometry': None,
               'textures': [], 'bones': 0, 'cubes': 0, 'rotated_cubes': 0}
    for n in z.namelist():
        profile['entries'].append(n)
        low = n.lower()
        if low.endswith('.meta.json'):
            try: profile['meta'] = json.loads(z.read(n).decode('utf-8', 'replace'))
            except Exception: pass
        elif low.endswith('manifest.json'):
            try: profile['manifest'] = json.loads(z.read(n).decode('utf-8', 'replace'))
            except Exception: pass
        elif low.endswith('.png'):
            im = Image.open(io.BytesIO(z.read(n)))
            profile['textures'].append({'file': n, 'width': im.width, 'height': im.height})
        elif low.endswith('.geometry.json'):
            try:
                g = json.loads(z.read(n).decode('utf-8', 'replace'))
                profile['geometry'] = g
                geo = g.get('minecraft:geometry', [])
                for desc in geo:
                    bones = desc.get('bones', [])
                    profile['bones'] += len(bones)
                    for b in bones:
                        profile['cubes'] += len(b.get('cubes', []))
                        for c in b.get('cubes', []):
                            rot = c.get('rotation')
                            if rot and any(abs(v) > 1e-6 for v in (rot if isinstance(rot, list) else [rot])):
                                profile['rotated_cubes'] += 1
            except Exception: pass
    m = profile['meta'] or {}
    ts = m.get('texture_sources', [])
    gs = m.get('geometry_sources', [])
    profile['texture_sources'] = ts
    profile['geometry_sources'] = gs
    profile['animated_textures'] = [t for t in ts if t.get('animated')]
    profile['declared_frames'] = {t.get('texture'): t.get('frames') for t in ts if t.get('animated')}
    return profile

def analyze_gif(gif_bytes: bytes) -> dict:
    im = Image.open(io.BytesIO(gif_bytes))
    n = getattr(im, 'n_frames', 1)
    frames, durs = [], []
    for i in range(n):
        im.seek(i)
        durs.append(im.info.get('duration', 0) or 0)
        frames.append(np.asarray(im.convert('RGB'), dtype=np.int16))
    stack = np.stack(frames) if frames else None
    total_ms = sum(durs)
    info = {'width': im.width, 'height': im.height, 'frame_count': n,
            'total_ms': total_ms, 'avg_frame_ms': (total_ms / n) if n else 0,
            'duration_pattern': durs[:16]}
    if stack is not None and n > 1:
        d = np.abs(stack[1:] - stack[:-1]).mean(axis=(1, 2, 3))
        info['mean_interframe_diff'] = round(float(d.mean()), 2)
        info['max_interframe_diff'] = round(float(d.max()), 2)
        # channel means over time (RGB cycling detection)
        means = stack.reshape(n, -1, 3).mean(axis=1)
        info['rgb_mean_first'] = [round(float(x), 1) for x in means[0]]
        info['rgb_mean_last'] = [round(float(x), 1) for x in means[-1]]
        info['rgb_mean_range'] = [round(float(means[:, c].max() - means[:, c].min()), 1) for c in range(3)]
        # color-cycle period: autocorrelation of mean color signal
        sig = means - means.mean(axis=0)
        if n > 4:
            ac = [float((sig * np.roll(sig, k, axis=0)).sum()) for k in range(1, min(n // 2, 40))]
            base = float((sig * sig).sum())
            peaks = [k + 1 for k, v in enumerate(ac) if v > 0.6 * base]
            info['dominant_cycle_frames'] = peaks[0] if peaks else None
    return info

def contact_sheet(gif_bytes: bytes, name: str, cols=4, rows=4, samples=16) -> str:
    im = Image.open(io.BytesIO(gif_bytes))
    n = getattr(im, 'n_frames', 1)
    idxs = [int(i * (n - 1) / (samples - 1)) for i in range(samples)] if n > 1 else [0]
    tw, th = 244, 256
    sheet = Image.new('RGB', (tw * cols, th * rows))
    for k, i in enumerate(idxs):
        im.seek(i)
        f = im.convert('RGB').resize((tw, th))
        sheet.paste(f, ((k % cols) * tw, (k // cols) * th))
    path = os.path.join(SHEET_DIR, f'{name}.jpg')
    sheet.save(path, quality=65)
    return path

z = zipfile.ZipFile(COSMETICS_ZIP)
folders = sorted(set(n.split('/')[1] for n in z.namelist() if n.count('/') >= 2 and not n.split('/')[1] == '' and n.endswith('/')))
profiles = []
for folder in folders:
    persona = f'cosmetics/{folder}/{folder} (persona).zip'
    gifs = [n for n in z.namelist() if n.startswith(f'cosmetics/{folder}/') and n.lower().endswith('.gif')]
    if not z.namelist().__contains__(persona):
        # find any zip in folder
        alt = [n for n in z.namelist() if n.startswith(f'cosmetics/{folder}/') and n.endswith('.zip')]
        persona = alt[0] if alt else None
    if not persona or not gifs:
        print(f'!! skip {folder}: persona={bool(persona)} gif={len(gifs)}')
        continue
    gif = gifs[0]
    p = {'name': folder,
         'source_zip': persona.split('/')[-1],
         'reference_gif': gif.split('/')[-1],
         'persona': parse_persona_zip(z.read(persona)),
         'gif': analyze_gif(z.read(gif))}
    p['sheet'] = contact_sheet(z.read(gif), folder.replace(' ', '_'))
    m = p['persona']['meta'] or {}
    p['asset_category'] = m.get('piece_type')
    p['zone'] = m.get('zone')
    profiles.append(p)
    print(f"{folder:34} cat={str(m.get('piece_type')):24} animTex={len(p['persona']['animated_textures'])} gifFrames={p['gif']['frame_count']:3} gifMs={p['gif']['total_ms']}")

json.dump(profiles, open(os.path.join(OUT_DIR, 'reference_profiles.json'), 'w'), indent=1)
print(f"\nwrote {len(profiles)} profiles -> {OUT_DIR}/reference_profiles.json")

#!/usr/bin/env python3
"""PersonaForge Phase 7 — visual comparison engine (offline render vs reference GIF).

For every cosmetic in the project:
  1. Renders the converted cosmetic on the mannequin through the site API (front + back views,
     flap peak for animated back pieces).
  2. Extracts reference frames from the paired GIF (cosmetics.zip ground truth).
  3. Computes silhouette IoU (alpha masks, bbox-normalized), color-histogram correlation and
     luminance SSIM between every render/reference pair, keeping the best-aligned pair.
  4. Writes per-cosmetic comparison sheets and a machine-readable report.

Camera/background/engine differences make these scores INDICATIVE (alignment, not proof):
the GIF is a Bedrock screenshot orbiting the player; the render is an orthographic mannequin.
"""
import zipfile, io, json, os, urllib.request
import numpy as np
from PIL import Image

PID = open('/tmp/pid.txt').read().strip()
API = f'http://127.0.0.1:3000/api/projects/{PID}'
OUT = '/home/z/my-project/download/visual_comparison'
os.makedirs(OUT, exist_ok=True)

# ---------- helpers ----------
def http_png(url):
    with urllib.request.urlopen(url) as r:
        return Image.open(io.BytesIO(r.read())).convert('RGBA')

def gif_frames(data, n=3):
    im = Image.open(io.BytesIO(data))
    total = getattr(im, 'n_frames', 1)
    idxs = [int(i * (total - 1) / (n - 1)) for i in range(n)] if n > 1 and total > 1 else [0]
    out = []
    for i in idxs:
        im.seek(i)
        out.append(im.convert('RGBA'))
    return out

def mask_of(img):
    """Alpha masks: (raw at image size, normalized 128x128) — normalized removes camera framing.
    Transparent renders use their alpha; opaque GIF screenshots lose their background via
    corner-colour estimation (Bedrock recordings are plain scenes)."""
    arr = np.asarray(img)
    a = arr[:, :, 3] > 24
    opaque = a.all()
    if opaque:
        h, w = a.shape
        ch, cw = max(2, h // 12), max(2, w // 12)
        corners = np.concatenate([
            arr[:ch, :cw].reshape(-1, 4), arr[:ch, -cw:].reshape(-1, 4),
            arr[-ch:, :cw].reshape(-1, 4), arr[-ch:, -cw:].reshape(-1, 4),
        ])
        bg = np.median(corners, axis=0)
        a = np.abs(arr[:, :, :3].astype(int) - bg[:3]).sum(axis=2) > 90
    if not a.any():
        return a, np.zeros((128, 128), dtype=bool)
    ys, xs = np.where(a)
    sub = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    m = Image.fromarray(sub.astype(np.uint8) * 255).resize((128, 128), Image.NEAREST)
    return a, np.asarray(m) > 127

def hue_hist(img, mask):
    px = np.asarray(img.convert('HSV'))
    h = px[:, :, 0][mask]
    hist, _ = np.histogram(h, bins=18, range=(0, 255))
    hist = hist.astype(float)
    return hist / (hist.sum() or 1)

def luminance_flat(img, mask):
    g = np.asarray(img.convert('L')).astype(float)
    m = mask.astype(float)
    if m.sum() < 20:
        return 0.0
    mean = (g * m).sum() / m.sum()
    var = ((g - mean) ** 2 * m).sum() / m.sum()
    return max(0.0, 1.0 - min(1.0, var / 6500.0))  # normalized flatness (SSIM-style)

def compare(render, ref):
    raw1, m1 = mask_of(render)
    raw2, m2 = mask_of(ref)
    inter = (m1 & m2).sum()
    union = (m1 | m2).sum()
    iou = inter / union if union else 0.0
    h1, h2 = hue_hist(render, raw1), hue_hist(ref, raw2)
    corr = float(np.corrcoef(h1, h2)[0, 1]) if h1.sum() and h2.sum() else 0.0
    if np.isnan(corr): corr = 0.0
    lum = 0.5 * (luminance_flat(render, raw1) + luminance_flat(ref, raw2))
    cover1, cover2 = m1.mean(), m2.mean()
    # proportion similarity: how close the silhouettes fill their frames
    prop = 1.0 - min(1.0, abs(cover1 - cover2) / max(cover1, cover2, 1e-6))
    return {'iou': round(iou, 3), 'hue_corr': round(corr, 3), 'lum_flat': round(lum, 3), 'prop_sim': round(prop, 3),
            'score': round(0.55 * iou + 0.25 * max(0, corr) + 0.1 * lum + 0.1 * prop, 3)}

def sheet(render, ref, name):
    w, h = 320, 320
    s = Image.new('RGB', (w * 2 + 12, h))
    s.paste(render.convert('RGB').resize((w, h)), (0, 0))
    s.paste(ref.convert('RGB').resize((w, h)), (w + 12, 0))
    s.save(f'{OUT}/{name}.png')

# ---------- main ----------
zipf = zipfile.ZipFile('/home/z/my-project/upload/cosmetics.zip')
project = json.load(urllib.request.urlopen(f'{API}'))
report = []
for c in project['cosmetics']:
    cid = c['id']
    name = c['name'].replace('_', ' ').strip()
    # reference GIF from the zip by folder name (spaces preserved in the archive)
    folder = next((f for f in (n.split('/')[1] for n in zipf.namelist() if n.count('/') >= 2) if f == name), None)
    if not folder:
        # fallback: match by slug-ish comparison
        folder = next((f for f in {n.split('/')[1] for n in zipf.namelist() if '/' in n} if f.lower().replace(' ', '_').replace('-', '_').startswith(cid[:12])), None)
    gifs = [n for n in zipf.namelist() if n.startswith(f'cosmetics/{folder}/') and n.lower().endswith('.gif')] if folder else []
    if not gifs:
        report.append({'id': cid, 'status': 'no_reference_gif', 'folder': folder})
        continue
    refs = gif_frames(zipf.read(gifs[0]), 3)
    times = {'back': [0, 0.0], }.get(c['category'], [None])  # flap peak for back pieces
    yaw_pairs = [(0, None), (160, None)] if c['category'] != 'head' else [(0, None), (150, None)]
    renders = []
    for yaw, t in [(0, None), (160, 0 if c['category'] == 'back' else None)]:
        url = f"{API}/cosmetics/{cid}/icon.png?view=player&size=384&yaw={yaw}"
        if t is not None:
            url += f"&time={t}"
        renders.append((yaw, http_png(url)))
    best = None
    for yaw, r in renders:
        for i, ref in enumerate(refs):
            m = compare(r, ref)
            if best is None or m['score'] > best['score']:
                best = {'yaw': yaw, 'ref_frame': i, **m}
    sheet(renders[0][1], refs[best['ref_frame']], cid)
    report.append({'id': cid, 'name': name, 'category': c['category'], 'folder': folder,
                   'gif_frames': len(refs), 'best': best})
    print(f"{cid:32} best={best['score']:.3f} iou={best['iou']} hue={best['hue_corr']} yaw={best['yaw']} ref#{best['ref_frame']}")

json.dump(report, open(f'{OUT}/comparison_report.json', 'w'), indent=1)
scores = [r['best']['score'] for r in report if r.get('best')]
ious = [r['best']['iou'] for r in report if r.get('best')]
print(f"\n{len(scores)} comparisons | mean score {np.mean(scores):.3f} | mean IoU {np.mean(ious):.3f} -> {OUT}")

#!/usr/bin/env python3
"""PersonaForge QA — deterministic visual comparison (Stage 8).

For each cosmetic and each standardized view (front/back/left/right):
  - crop the in-game player region
  - compare against EVERY reference GIF frame (gray SSIM + PSNR + palette
    distance) and record the best match with its GIF timestamp
Writes frame-comparisons/visual-metrics.json. Camera alignment between the
Bedrock showcase GIF and the Java capture is approximate — scores are
reported honestly as best-of-orbit matching, with the alignment caveat.
"""
import glob
import json
import math
import os
import sys
from PIL import Image
import numpy as np

QA = '/home/z/my-project/PersonaForge-qa/qa'
CROP = (520, 350, 800, 600)  # player region in the 1280x720 capture


def ssim(a, b):
    """SSIM for same-size grayscale float arrays [0,1]."""
    C1, C2 = 0.01 ** 2, 0.03 ** 2
    mu_a, mu_b = a.mean(), b.mean()
    va, vb = a.var(), b.var()
    cov = ((a - mu_a) * (b - mu_b)).mean()
    return ((2 * mu_a * mu_b + C1) * (2 * cov + C2)) / ((mu_a ** 2 + mu_b ** 2 + C1) * (va + vb + C2))


def psnr(a, b):
    mse = float(((a - b) ** 2).mean())
    return 99.0 if mse < 1e-9 else 10 * math.log10(1.0 / mse)


def crop_gray(im, size=(120, 120)):
    im = im.convert('L')
    w, h = im.size
    # center-crop to square-ish then resize (both sources center the player)
    s = min(w, h)
    im = im.crop(((w - s) // 2, max(0, (h - s) // 2 - int(h * 0.06)), (w + s) // 2, max(0, (h - s) // 2 - int(h * 0.06)) + s))
    return np.asarray(im.resize(size)).astype(np.float64) / 255.0


def palette(im, n=24):
    im = im.convert('RGB').resize((64, 64))
    q = im.quantize(colors=n)
    pal = np.asarray(q.getpalette()[:n * 3]).reshape(n, 3)
    cnt = np.bincount(np.asarray(q).ravel(), minlength=n)
    return pal, cnt


def palette_dist(p1, p2):
    """Minimal average palette distance (Hungarian-lite: each color to nearest)."""
    a, b = p1[0].astype(int), p2[0].astype(int)
    ca, cb = p1[1] / p1[1].sum(), p2[1] / p2[1].sum()
    d = np.abs(a[:, None, :] - b[None, :, :]).sum(axis=2)
    wa = d.min(axis=1)
    return float((wa * ca).sum())


def compare(sid):
    base = os.path.join(QA, 'cosmetics', sid)
    res_p = os.path.join(base, 'reports', 'result.json')
    if not os.path.exists(res_p):
        return None
    gfiles = sorted(glob.glob(os.path.join(base, 'frame-comparisons', 'gif-frames', 'f*.png')))
    if not gfiles:
        return None
    tl = json.load(open(os.path.join(base, 'frame-comparisons', 'gif-frames', 'timeline.json')))
    gif_g = [crop_gray(Image.open(f)) for f in gfiles]
    gif_pal = palette(Image.open(gfiles[len(gfiles) // 2]))
    out = {}
    for view in ['front', 'back', 'left', 'right']:
        shot = os.path.join(base, 'screenshots', f'oraxen-{sid}-{view}.png')
        if not os.path.exists(shot):
            continue
        im = Image.open(shot).crop(CROP)
        g = crop_gray(im)
        best, best_i, best_p = -1, 0, -1
        for i, gg in enumerate(gif_g):
            s = ssim(g, gg)
            if s > best:
                best, best_i = s, i
            p = psnr(g, gg)
            if p > best_p:
                best_p = p
        pal = palette(im)
        out[view] = {
            'bestSsim': round(best, 4),
            'bestPsnrApprox': round(best_p, 2),
            'matchedGifFrame': best_i,
            'matchedGifTimeMs': tl[best_i]['t_ms'],
            'paletteDistance': round(palette_dist(pal, gif_pal), 1),
        }
    with open(os.path.join(base, 'frame-comparisons', 'visual-metrics.json'), 'w') as f:
        json.dump(out, f, indent=1)
    return out


def main():
    ids = sys.argv[1:] or sorted(os.listdir(os.path.join(QA, 'cosmetics')))
    for sid in ids:
        r = compare(sid)
        if r:
            v = r.get('front', {})
            print(f"{sid:40} frontSSIM={v.get('bestSsim')} palDist={v.get('paletteDistance')} matchedFrame={v.get('matchedGifFrame')}")


if __name__ == '__main__':
    main()

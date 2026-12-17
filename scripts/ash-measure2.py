#!/usr/bin/env python3
"""Measure Ash Wings pixels using exact camera projection (feet y=554 front, 8.97 px/px)."""
import numpy as np
from PIL import Image

QA = '/home/z/my-project/PersonaForge-qa/qa/cosmetics/ash_wings/screenshots'
FR = {'front': (640, 554, 8.97), 'back': (640, 554, 8.97), 'left': (640, 538, 9.19), 'right': (640, 538, 9.19)}

for view, (cx, fy, pp) in FR.items():
    im = np.asarray(Image.open(f'{QA}/oraxen-ash_wings-{view}.png').convert('RGB'), int)
    mx = im.max(axis=2)
    mn = im.min(axis=2)
    chroma = mx - mn
    wing = (mx < 150) & (chroma < 32) & (mn > 18)
    # ROI: x within 16 player px of centre (±2.5 blocks), y from head top-8px to feet+2
    h, w = wing.shape
    roi = np.zeros_like(wing)
    x0, x1 = int(cx - 16 * pp), int(cx + 16 * pp)
    y0, y1 = int(fy - 40 * pp), int(fy + 2 * pp)
    x0, x1 = max(0, x0), min(w, x1)
    y0, y1 = max(0, y0), min(h, y1)
    roi[y0:y1, x0:x1] = wing[y0:y1, x0:x1]
    ys, xs = np.where(roi)
    if not len(ys):
        print(f'{view}: NO wing pixels')
        continue
    ppx = (xs - cx) / pp
    ppy = (fy - ys) / pp
    # exclude the hair: black hair occupies head 24..32 near |x|<5
    keep = ~((np.abs(ppx) < 5) & (ppy > 23))
    ppx, ppy = ppx[keep], ppy[keep]
    print(f'{view}: n={len(ppx)} player-px x {ppx.min():.1f}..{ppx.max():.1f}  y {ppy.min():.1f}..{ppy.max():.1f}')
    # histogram of x in 2px bins
    hist, edges = np.histogram(ppx, bins=np.arange(-16, 18, 2))
    print('   x hist:', ' '.join(f'{int(e)}:{c}' for e, c in zip(edges[:-1], hist) if c))

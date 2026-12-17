#!/usr/bin/env python3
"""Find precise opaque component bounding boxes (64-space) to derive the persona body layout."""
from PIL import Image
import sys
import numpy as np
from scipy import ndimage

for f in sys.argv[1:]:
    img = Image.open(f).convert('RGBA')
    W, H = img.size
    k = max(1, W // 64) if W > 64 else 1
    a = np.array(img)[:, :, 3] > 0
    lab, n = ndimage.label(a, structure=np.ones((3, 3)))
    print(f'\n== {f} ({W}x{H}, k={k}) — {n} components')
    comps = []
    for i in range(1, n + 1):
        ys, xs = np.where(lab == i)
        if len(ys) < 12: continue
        comps.append((xs.min(), ys.min(), xs.max(), ys.max(), len(ys)))
    comps.sort(key=lambda c: (c[1], c[0]))
    for x0, y0, x1, y1, px in comps[:24]:
        w, h = x1 - x0 + 1, y1 - y0 + 1
        print(f'  texel({x0:4d},{y0:4d})-({x1:4d},{y1:4d})  {w}x{h}  px={px}   | 64-space ({x0//k},{y0//k})-({x1//k},{y1//k}) {w//k}x{h//k}')

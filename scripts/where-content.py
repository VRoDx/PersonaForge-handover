#!/usr/bin/env python3
"""Find opaque content regions in a texture and compare with expected skin-layout boxes."""
from PIL import Image
import sys

f = sys.argv[1]
img = Image.open(f).convert('RGBA')
W, H = img.size
print(f'{f}: {W}x{H}')
k = W // 64 if W >= 64 else 1
print(f'k={k} (64-space: {W//k}x{H//k})')

# opaque bounding boxes via coarse 8px (64-space: 4px) grid scan
import numpy as np
a = np.array(img)
alpha = a[:, :, 3]
rows = np.where(alpha.max(axis=1) > 0)[0]
cols = np.where(alpha.max(axis=0) > 0)[0]
if len(rows):
    print(f'content bbox (texels): x {cols.min()}..{cols.max()}, y {rows.min()}..{rows.max()}')
    print(f'  in 64-space: x {cols.min()//k}..{cols.max()//k}, y {rows.min()//k}..{rows.max()//k}')

# standard skin boxes in 64-space, content opacity per box
BOXES = {
    'body(16,16 8x12x4)': (16, 16, 40, 32),
    'armR(40,16 4x12x4)': (40, 16, 56, 32),
    'armL(32,48 4x12x4)': (32, 48, 48, 64),
    'legR(0,16 4x12x4)': (0, 16, 16, 32),
    'legL(16,48 4x12x4)': (16, 48, 32, 64),
    'bodyOv(16,32)': (16, 32, 40, 48),
    'armROv(40,32)': (40, 32, 56, 48),
    'armLOv(48,48)': (48, 48, 64, 64),
    'legROv(0,32)': (0, 32, 16, 48),
    'legLOv(0,48)': (0, 48, 16, 64),
    'head(0,0 8x8x8)': (0, 0, 32, 16),
}
for name, (x0, y0, x1, y1) in BOXES.items():
    box = alpha[y0*k:y1*k, x0*k:x1*k]
    if box.size:
        pct = (box > 0).mean() * 100
        print(f'  {name:22s}: {pct:5.1f}% opaque')

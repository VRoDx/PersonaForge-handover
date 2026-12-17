#!/usr/bin/env python3
"""Per-box best-fit position search on the art mask, per tile. Boxes: limbs 16x16, body 24x16."""
from PIL import Image
import numpy as np
import sys

BOXES = {
    'body': (24, 16), 'bodyOv': (24, 16),
    'legR': (16, 16), 'legL': (16, 16), 'legROv': (16, 16), 'legLOv': (16, 16),
    'armR': (16, 16), 'armL': (16, 16), 'armROv': (16, 16), 'armLOv': (16, 16),
}

def best_fit(mask, w, h, exclude_near=None):
    op = mask > 0
    total = op.sum()
    best = None
    for y in range(0, 64 - h + 1):
        for x in range(0, 64 - w + 1):
            m = op[y:y+h, x:x+w]
            score = int(m.sum())
            # prefer positions near standard-ish rows (art density) — pure max
            if best is None or score > best[0]:
                best = (score, x, y)
    return best, total

for f in sys.argv[1:]:
    img = Image.open(f).convert('RGBA')
    print(f'\n== {f.split("/")[-1]}')
    for ti, (x0, y0) in enumerate([(0, 0), (64, 0), (0, 64), (64, 64)]):
        tile = np.array(img.crop((x0, y0, x0 + 64, y0 + 64)))[:, :, 3]
        if (tile > 0).sum() < 40:
            print(f'  tile{ti}: (nearly empty, {(tile>0).sum()}px)')
            continue
        out = []
        for name, (w, h) in BOXES.items():
            (score, bx, by), total = best_fit(tile, w, h)
            out.append(f'{name}=({bx},{by})x{score}')
        print(f'  tile{ti}: ' + '  '.join(out))

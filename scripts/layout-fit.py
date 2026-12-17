#!/usr/bin/env python3
"""Brute-force test candidate tile layouts: which covers the most opaque art across many pieces."""
from PIL import Image
import numpy as np
import glob, os

# boxes: name -> (u, v, w, h) in tile-local 64-space; w=2*dz+2*dx, h=dz+dy
def boxes_for(kind):
    # kind: shifted / std / shifted_armlov40 / shifted_leftright_swap
    if kind == 'shifted':
        return {
            'legR': (0, 0, 16, 16), 'body': (16, 0, 24, 16), 'armR': (40, 0, 16, 16),
            'legROv': (0, 16, 16, 16), 'bodyOv': (16, 16, 24, 16), 'armROv': (40, 16, 16, 16),
            'legL': (16, 32, 16, 16), 'armL': (32, 32, 16, 16),
            'legLOv': (0, 48, 16, 16), 'armLOv': (48, 48, 16, 16),
        }
    if kind == 'shifted_armlov40':
        b = dict(boxes_for('shifted')); b['armLOv'] = (40, 48, 16, 16); return b
    if kind == 'shifted_leglov32':
        b = dict(boxes_for('shifted')); b['legLOv'] = (32, 32, 16, 16); b['armLOv'] = (48, 48, 16, 16); return b
    if kind == 'std':
        return {
            'legR': (0, 16, 16, 16), 'body': (16, 16, 24, 16), 'armR': (40, 16, 16, 16),
            'legROv': (0, 32, 16, 16), 'bodyOv': (16, 32, 24, 16), 'armROv': (40, 32, 16, 16),
            'legL': (16, 48, 16, 16), 'armL': (32, 48, 16, 16),
            'legLOv': (0, 48, 16, 16), 'armLOv': (48, 48, 16, 16),
        }
    if kind == 'shifted_left40':
        # left limbs in row1/2 extended: legL(48,0) armL(56,0)?? 8 wide impossible; try legL(48,32) armL(56,32)?
        b = dict(boxes_for('shifted')); b['legL'] = (48, 0, 16, 16); b['armL'] = (56, 16, 8, 16); return b
    raise ValueError(kind)

def coverage(a, boxes):
    op = a > 0
    total = op.sum()
    if total == 0: return 0.0, {}
    cov = np.zeros_like(op)
    per = {}
    for name, (u, v, w, h) in boxes.items():
        m = np.zeros_like(op); m[v:v+h, u:u+w] = True
        hit = (op & m).sum()
        per[name] = int(hit)
        cov |= m
    return float((op & cov).sum() / total), per

files = [
    ('suit', '/home/z/my-project/scripts/diag-out/black_tie_suit_top_src_body.png'),
    ('jeans', '/home/z/my-project/scripts/diag-out/vintage_black_jeans_src_body.png'),
    ('trousers', '/home/z/my-project/scripts/diag-out/cosmic_galaxy_void_neon_trousers_src_cosmic_galaxy_void_neon_trousers_body.png'),
    ('tattoo', '/home/z/my-project/scripts/diag-out/rgb_tattoo_src_body.png'),
    ('shirt', '/home/z/my-project/scripts/diag-out/flaming_skull_shirt_src_flaming_skull_shirt.png'),
    ('gloves', '/home/z/my-project/scripts/diag-out/robot_gloves_src_texture.png'),
    ('ducky', '/home/z/my-project/scripts/diag-out/ducky_pajamas_src_body.png'),
]
for kind in ['shifted', 'shifted_armlov40', 'shifted_leglov32', 'std', 'shifted_left40']:
    B = boxes_for(kind)
    print(f'== layout {kind}')
    for name, f in files:
        img = Image.open(f).convert('RGBA')
        tile = np.array(img.crop((0, 0, 64, 64)))[:, :, 3]
        c, per = coverage(tile, B)
        top = sorted(per.items(), key=lambda kv: -kv[1])[:4]
        print(f'   {name:9s}: {c*100:5.1f}%   top: {top}')

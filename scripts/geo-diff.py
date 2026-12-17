#!/usr/bin/env python3
"""Deterministic geometric analysis: wings vs bare baseline.

Masks the cosmetic as (cosmetic view) XOR (bare view of the same skin/camera),
then reports the changed-pixel bounding box in both screen and player px.
Calibrates the player frame from the bare-front.png skin (head top / feet).
"""
import sys
from PIL import Image, ImageChops
import numpy as np

QA = '/home/z/my-project/PersonaForge-qa/qa'


def diff_mask(cos_shot, bare_shot, thresh=24):
    a = np.asarray(Image.open(cos_shot).convert('RGB'), int)
    b = np.asarray(Image.open(bare_shot).convert('RGB'), int)
    d = np.abs(a - b).max(axis=2)
    m = d > thresh
    return m


def bbox(m):
    ys, xs = np.where(m)
    if not len(ys):
        return None
    return xs.min(), xs.max(), ys.min(), ys.max(), m.sum()


def calib(bare_front):
    """Find the player in the bare front shot: skin/shirt/pants columns are
    near-vertical bands; use column-wise non-sky/non-ground extent."""
    a = np.asarray(Image.open(bare_front).convert('RGB'), int)
    h, w, _ = a.shape
    # sky is blue-dominant at top; ground green at bottom
    sky = (a[:, :, 2] > a[:, :, 0] + 15) & (a[:, :, 2] > a[:, :, 1] + 15)
    grass = (a[:, :, 1] > a[:, :, 0] + 15) & (a[:, :, 1] > a[:, :, 2] + 15)
    other = ~sky & ~grass
    cols = other.sum(axis=0)
    player_cols = np.where(cols > 5)[0]
    rows = other[:, player_cols.min():player_cols.max()].sum(axis=1)
    player_rows = np.where(rows > 2)[0]
    return player_cols.min(), player_cols.max(), player_rows.min(), player_rows.max()


def main(sid):
    base = f'{QA}/cosmetics/{sid}/screenshots'
    for view in ['front', 'back', 'left', 'right']:
        try:
            m = diff_mask(f'{base}/oraxen-{sid}-{view}.png', f'{QA}/screenshots/bare/bare-{view}.png')
        except FileNotFoundError as e:
            print(view, 'missing', e)
            continue
        bb = bbox(m)
        if not bb:
            print(view, 'no diff')
            continue
        x0, x1, y0, y1, n = bb
        print(f'{view}: diff bbox x {x0}..{x1}  y {y0}..{y1}  ({n} px)')
    px0, px1, py0, py1 = calib(f'{QA}/screenshots/bare/bare-front.png')
    print(f'player front: x {px0}..{px1} y {py0}..{py1}  height {py1-py0}px = 32 player px -> {(py1-py0)/32:.2f} screen px/player px')


if __name__ == '__main__':
    main(sys.argv[1])

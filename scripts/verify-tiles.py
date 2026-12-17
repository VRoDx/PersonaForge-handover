#!/usr/bin/env python3
"""Verify the 4-tile (64x64) hypothesis: compare quadrants and frame structure."""
from PIL import Image
import numpy as np
import sys

for f in sys.argv[1:]:
    img = Image.open(f).convert('RGBA')
    W, H = img.size
    print(f'\n== {f} {W}x{H}')
    fw = fh = 128
    nframes = H // fh if H > fh else 1
    print(f'frames={nframes}')
    for fi in range(min(nframes, 3)):
        frame = img.crop((0, fi * fh, W, (fi + 1) * fh))
        a = np.array(frame)[:, :, 3]
        quads = [a[0:64, 0:64], a[0:64, 64:128], a[64:128, 0:64], a[64:128, 64:128]]
        ops = [int((q > 0).sum()) for q in quads]
        same01 = np.array_equal(quads[0], quads[1])
        same02 = np.array_equal(quads[0], quads[2])
        same03 = np.array_equal(quads[0], quads[3])
        print(f'  frame{fi}: opaque/tile={ops} tile1==tile0:{same01} tile2==tile0:{same02} tile3==tile0:{same03}')
        # diff bbox if not same
        if not same01:
            d = (quads[0] > 0) != (quads[1] > 0)
            ys, xs = np.where(d)
            if len(ys): print(f'    tile0-vs-tile1 diff bbox: ({xs.min()},{ys.min()})-({xs.max()},{ys.max()})')
        if not same02:
            d = (quads[0] > 0) != (quads[2] > 0)
            ys, xs = np.where(d)
            if len(ys): print(f'    tile0-vs-tile2 diff bbox: ({xs.min()},{ys.min()})-({xs.max()},{ys.max()})')

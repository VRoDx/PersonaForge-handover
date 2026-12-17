#!/usr/bin/env python3
"""Segment the smoky-grey Ash Wings pixels in the QA screenshots and measure geometry."""
from PIL import Image
import numpy as np

QA = '/home/z/my-project/PersonaForge-qa/qa/cosmetics/ash_wings/screenshots'

for view in ['front', 'back', 'left', 'right']:
    im = np.asarray(Image.open(f'{QA}/oraxen-ash_wings-{view}.png').convert('RGB'), int)
    r, g, b = im[:, :, 0], im[:, :, 1], im[:, :, 2]
    mx = im.max(axis=2)
    mn = im.min(axis=2)
    # dark smoky grey: dark, low chroma, but not black-black(hair is near-black 30ish?)
    wing = (mx < 130) & ((mx - mn) < 35) & (mn > 25)
    # exclude hair: hair is very dark (max<60) and only near head
    ys, xs = np.where(wing)
    if not len(ys):
        print(view, 'none')
        continue
    print(f'{view}: n={len(ys)}  x {xs.min()}..{xs.max()}  y {ys.min()}..{ys.max()}')
    # column profile to see horizontal spread
    hist = wing.sum(axis=0)
    nz = np.where(hist > 3)[0]
    print(f'   cols with wing px: {nz.min()}..{nz.max()}')
    # vertical profile
    vhist = wing.sum(axis=1)
    nz2 = np.where(vhist > 3)[0]
    print(f'   rows with wing px: {nz2.min()}..{nz2.max()}')

#!/usr/bin/env python3
"""Locate the player in each QA view shot, build the player-px frame, then
measure the dark-grey wing pixels near the player (Ash Wings case)."""
from PIL import Image
import numpy as np

QA = '/home/z/my-project/PersonaForge-qa/qa/cosmetics/ash_wings/screenshots'

# wearer skin: black hair, skin face, GREEN shirt, BLUE pants (from VLM report)
for view in ['front', 'back', 'left', 'right']:
    im = np.asarray(Image.open(f'{QA}/oraxen-ash_wings-{view}.png').convert('RGB'), int)
    r, g, b = im[:, :, 0], im[:, :, 1], im[:, :, 2]
    mx = im.max(axis=2)
    mn = im.min(axis=2)
    chroma = mx - mn
    # player: green shirt (g dominant, dark-ish) + blue pants (b dominant, not sky-bright)
    shirt = (g > r + 20) & (g > b + 20) & (g < 200)
    pants = (b > r + 20) & (b > g + 15) & (b < 170) & (r < 90)
    player = shirt | pants
    ys, xs = np.where(player)
    cx = (xs.min() + xs.max()) / 2
    feet = ys.max()
    headtop = ys.min() - 4  # pants/shirt start at shoulders (y=24 player px); head above
    px_per = (feet - (ys.min() - 0))  # shirt-top..feet = 24..32+12? shirt top at shoulder y=24 player px
    # shoulder (24) .. feet (0) = 24 player px
    pp = (feet - ys.min()) / 24.0
    print(f'{view}: player cx={cx:.0f} shoulder_y={ys.min()} feet_y={feet}  px/player-px={pp:.2f}')
    # wing mask: dark low-chroma grey, exclude black hair band near head top (head is above shoulder: rows shoulder-14*pp..shoulder)
    wing = (mx < 140) & (chroma < 30) & (mn > 20)
    # limit to x within player ± 4 blocks: player width 32 px -> too wide; use ±1.5 blocks = ±(1.5*16*pp*0.9375)
    lim = int(1.6 * 16 * pp * 0.9375)
    x0, x1 = int(cx - lim), int(cx + lim)
    sub = np.zeros_like(wing)
    sub[:, x0:x1] = wing[:, x0:x1]
    # exclude hair rows: head occupies shoulder-...: head top = shoulder - 8*pp... head 8px + neck? head bottom at 24, top at 32: screen shoulder_y - 8*pp .. shoulder_y
    hh = ys.min() - int(8 * pp)  # approx head top
    hairband = np.zeros_like(sub)
    hairband[max(0, hh):ys.min(), :] = True
    # hair is on TOP of head: exclude rows above shoulder
    sub[:ys.min(), :] = False
    ys2, xs2 = np.where(sub)
    if not len(ys2):
        print('   wings: none visible')
        continue
    # player-px coords
    ppx = (xs2 - cx) / pp
    ppy = (feet - ys2) / pp
    print(f'   wings n={len(ys2)} player-px x {ppx.min():.1f}..{ppx.max():.1f} y {ppy.min():.1f}..{ppy.max():.1f}')
    print(f'   (source spec: x -13.3..13.3, y 5..35 relative feet; body half-width 4, arms 8)')

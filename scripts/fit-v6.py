#!/usr/bin/env python3
"""Definitive camera + transform fit from the v6 platform probe scene.

Known 3D (player-local blocks, player feet at origin, faces +Z/south; camera south of player):
 - Platform top quad corners (y=0 plane): (−0.5,0,−0.5),(1.5,0,−0.5),(−0.5,0,1.5),(1.5,0,1.5)
 - Marker cubes (model px 1..3 / 13..15 per axis), head-slot transform unknown:
   player_pos = anchor + σ·(model − 8) with unknowns anchor(3), σ(3)
 - Screen: camera at (0, E, 3.2), yaw 180, pitch 8, vertical FOV F, 1280x720.

Measurements (front view, daylight):
 - Platform grey top bbox: x 507..772, y 467..632 (top face incl. perspective extremes)
 - far edge (z=−0.5) around y 467; near edge around y ~632 (bottom of top-face)
 - widest row ~505 (x 505..778)
 - markers (screen x,y):
   red   (653.6, 455.7)  [mx2, my2, mz2]
   blue  (653.9, 429.1)  [mx2, my14, mz2]
   yellow(652.3, 416.5)  [mx2, my14, mz14]
   purple(626.7, 416.5)  [mx14, my14, mz14]
   orange(625.1, 429.1)  [mx14, my14, mz2]
   magenta(625.4, 455.7) [mx14, my2, mz2]
 - VLM player: head top ~424, feet ~526 (soft)
"""
import math
import numpy as np
from scipy.optimize import least_squares

YAW, PITCH = math.radians(180), math.radians(8)
H = 720


def cam_basis():
    fwd = np.array([-math.sin(YAW) * math.cos(PITCH), -math.sin(PITCH), math.cos(YAW) * math.cos(PITCH)])
    right = np.array([-math.cos(YAW), 0, -math.sin(YAW)])
    up = np.cross(right, fwd)
    return fwd, right, up


def project(world, eye, fov):
    fwd, right, up = cam_basis()
    cam = np.array([0.0, eye, 3.2])
    d = world - cam
    f = d @ fwd
    focal = (H / 2) / math.tan(math.radians(fov / 2))
    return np.array([640 + (d @ right) / f * focal, 360 - (d @ up) / f * focal])


PLATFORM = [(-0.5, 0, -0.5), (1.5, 0, -0.5), (-0.5, 0, 1.5), (1.5, 0, 1.5)]
# platform screen anchors (approximate from measurements):
PLAT_SCR = {
    (-0.5, 0, -0.5): (505, 467),    # far-left  (widest row start, far row)
    (1.5, 0, -0.5): (778, 467),    # far-right
    (-0.5, 0, 1.5): (505, 632),     # near-left (approx)
    (1.5, 0, 1.5): (778, 632),     # near-right (approx)
}
MARK = [
    ((2, 2, 2), 653.6, 455.7),
    ((2, 14, 2), 653.9, 429.1),
    ((2, 14, 14), 652.3, 416.5),
    ((14, 14, 14), 626.7, 416.5),
    ((14, 14, 2), 625.1, 429.1),
    ((14, 2, 2), 625.4, 455.7),
]
PLAYER = [((0, 32.0 / 16, 0), 640, 424), ((0, 0, 0), 640, 526)]  # head top, feet (VLM soft, weight low)


def resid(x):
    sx, sy, sz, ax, ay, az, eye, fov = x
    out = []
    # markers: model px -> player px: p_player = anchor + s*(m - 8)
    for (m, mx_s, my_s) in MARK:
        world = np.array([ax + sx * (m[0] - 8), ay + sy * (m[1] - 8), az + sz * (m[2] - 8)]) / 16.0
        s = project(world, eye, fov)
        out += [s[0] - mx_s, s[1] - my_s]
    # platform (exact, high weight)
    for p, (px_s, py_s) in PLAT_SCR.items():
        s = project(np.array(p, float), eye, fov)
        out += [s[0] - px_s, s[1] - py_s]
    # player anchors (soft, x4 weight = weaker)
    for p, px_s, py_s in PLAYER:
        s = project(np.array(p, float), eye, fov)
        out += [(s[0] - px_s) * 0.3, (s[1] - py_s) * 0.3]
    return out


best = None
for s0 in (0.6, 0.8, 1.0, 1.25):
    sol = least_squares(resid, [s0, s0, s0, 0, 1.6, 0, 1.6, 100.0],
                        bounds=([0.3, 0.3, 0.3, -8, -2, -8, 0.5, 70], [3, 3, 3, 8, 6, 8, 4.5, 130]),
                        xtol=1e-15, ftol=1e-15, max_nfev=40000)
    if best is None or sol.cost < best.cost:
        best = sol

sx, sy, sz, ax, ay, az, eye, fov = best.x
print(f'cost {best.cost:.2f} maxresid {np.abs(best.fun).max():.2f}px')
print(f'scale/player-px per model unit: sx={sx:.4f} sy={sy:.4f} sz={sz:.4f}')
print(f'anchor (model 8,8,8 -> player px): ({ax:.2f}, {ay:.2f}, {az:.2f})')
print(f'camera eye {eye:.3f} blocks, fov {fov:.2f}')
for (m, MX, MY) in MARK:
    world = np.array([ax + sx*(m[0]-8), ay + sy*(m[1]-8), az + sz*(m[2]-8)])/16.0
    s = project(world, eye, fov)
    print(f'  {m}: pred ({s[0]:.1f},{s[1]:.1f}) meas ({MX},{MY})')
for p, (PX, PY) in PLAT_SCR.items():
    s = project(np.array(p, float), eye, fov)
    print(f'  plat {p}: pred ({s[0]:.1f},{s[1]:.1f}) meas ({PX},{PY})')

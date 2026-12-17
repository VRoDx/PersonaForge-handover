#!/usr/bin/env python3
"""Joint fit of the head-slot transform + camera from the CLEAN v2 probe scene.

Scene: wearer at origin, faces +Z (south); camera at wearer + (0, 1.75, 3.2) + EYE
(spectator eye offset unknown E), yaw 180, pitch 8, FOV unknown F (vertical), 720p.
Player frame: feet (0,0,0) at screen (639.5, 490); head top (0,32,0) at (639.5, 398).

Markers (model px) -> screen (x, y):
  A(2,2,2)->(626.6,415.9) C(14,2,2)->(652.4,415.9)
  D(2,14,14)->(624.8,457.5) B(14,14,14)->(654.2,457.5)
  (x-pair assignment ambiguity handled by trying flips)
"""
import math
import numpy as np
from scipy.optimize import least_squares

PPB = 0.9375 / 16.0  # blocks per player px
YAW, PITCH = math.radians(180), math.radians(8)


def project(world, eye, fov):
    cam = np.array([0.0, eye, 3.2])
    yr, pr = YAW, PITCH
    fwd = np.array([-math.sin(yr) * math.cos(pr), -math.sin(pr), math.cos(yr) * math.cos(pr)])
    right = np.array([-math.cos(yr), 0, -math.sin(yr)])
    up = np.cross(right, fwd)
    d = world - cam
    f = d @ fwd
    focal = (720 / 2) / math.tan(math.radians(fov / 2))
    return 640 + (d @ right) / f * focal, 360 - (d @ up) / f * focal


def model2world(p, x):
    """model px -> world blocks: player = O + diag(s) * model + display translation 0."""
    fx, ax, fy, ay, fz, az = x[:6]
    world_px = np.array([fx * p[0] + ax, fy * p[1] + ay, fz * p[2] + az])
    return world_px * PPB


MK = {
    'A': ((2, 2, 2), 626.6, 415.9),
    'C': ((14, 2, 2), 652.4, 415.9),
    'D': ((2, 14, 14), 624.8, 457.5),
    'B': ((14, 14, 14), 654.2, 457.5),
}
PLAYER = [((0, 32, 0), 639.5, 398.0), ((0, 0, 0), 639.5, 490.0)]


def resid(x):
    fx, ax, fy, ay, fz, az, eye, fov = x
    out = []
    for (mp, sx, sy) in list(MK.values()) + PLAYER:
        world = model2world(mp, x)
        px_, py_ = project(world, eye, fov)
        out += [px_ - sx, py_ - sy]
    return out


best = None
for flipx in (1, -1):
    for flipz in (1, -1):
        # swap x assignments when flipped
        mk = dict(MK)
        if flipx == -1:
            mk['A'], mk['C'] = ((2, 2, 2), 652.4, 415.9), ((14, 2, 2), 626.6, 415.9)
            mk['D'], mk['B'] = ((2, 14, 14), 654.2, 457.5), ((14, 14, 14), 624.8, 457.5)
        x0 = [0.75 * flipx, 0, -1.2, 28.2, 0.75 * flipz, 5, 2.0, 110]
        lo = [-3, -20, -3, -20, -3, -20, 0, 80]
        hi = [3, 20, 3, 40, 3, 40, 4, 130]
        sol = least_squares(resid, x0, bounds=(lo, hi), xtol=1e-15, ftol=1e-15, max_nfev=20000)
        if best is None or sol.cost < best[0].cost:
            best = (sol, flipx, flipz)

sol, flipx, flipz = best
fx, ax, fy, ay, fz, az, eye, fov = sol.x
print(f'cost={sol.cost:.2f} maxresid={np.abs(sol.fun).max():.2f}px  flips x={flipx} z={flipz}')
print(f'scale: sx={fx:.4f} sy={fy:.4f} sz={fz:.4f}  (player px per model px)')
print(f'anchor: model(0,0,0) -> player ({ax:.2f}, {ay:.2f}, {az:.2f})')
print(f'model(8,8,8) centre -> player ({fx*8+ax:.2f}, {fy*8+ay:.2f}, {fz*8+az:.2f})')
print(f'camera: eye={eye:.3f} fov={fov:.2f}')
for k, (mp, sx, sy) in MK.items():
    w = model2world(mp, sol.x)
    p = project(w, eye, fov)
    print(f'  {k} {mp}: pred ({p[0]:.1f},{p[1]:.1f}) meas ({sx},{sy})')

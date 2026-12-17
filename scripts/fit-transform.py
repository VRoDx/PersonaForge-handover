#!/usr/bin/env python3
"""Fit the exact head-slot item transform from the 4-marker probe.

Markers (model px centres): A(2,2,2) B(14,14,14) C(14,2,2) D(2,14,14)
Screen: comp1 (626.6,415.9) comp2 (652.4,415.9) comp3 (624.8,457.5) comp4 (654.2,457.5)
Player: feet 490, head top 398, cx 639.5 (pp 2.875)

World model: player faces +Z (camera at +Z, 3.2 blocks), eye at (0, eyeY, 3.2),
yaw 180 pitch 8, FOV 110 vertical, 720p. Player px: 1 px = 0.9375/16 blocks.
"""
import math
import numpy as np
from scipy.optimize import least_squares

PPB = 0.9375 / 16.0  # blocks per player px
focal = (720 / 2) / math.tan(math.radians(110 / 2))
CAM = np.array([0.0, 0.0, 0.0])
YAW, PITCH = math.radians(180), math.radians(8)
FWD = np.array([-math.sin(YAW) * math.cos(PITCH), -math.sin(PITCH), math.cos(YAW) * math.cos(PITCH)])
RIGHT = np.array([-math.cos(YAW), 0, -math.sin(YAW)])
UP = np.cross(RIGHT, FWD)

markers = [  # (model px, screen x, screen y)
    ((2, 2, 2), 626.6, 415.9),
    ((14, 2, 2), 652.4, 415.9),     # assignment A/C ambiguous: try all consistent labelings
    ((2, 14, 14), 624.8, 457.5),
    ((14, 14, 14), 654.2, 457.5),
]
# NOTE: which of comp1/comp2 is mx=2 vs mx=14, and which of comp3/comp4 — sign of fx
# is free, so the pairing only needs: upper-left/upper-right are (mx 2, mz 2) and
# (mx 14, mz 2) in some x order; lower pair are (mx 2, mz 14) and (mx 14, mz 14)
# in the SAME x order.

PLAYER = [((0, 32, 0), 639.5, 398.0), ((0, 0, 0), 639.5, 490.0)]  # head top, feet


def project(p):
    d = p - CAM
    f = d @ FWD
    return 640 + (d @ RIGHT) / f * focal, 360 - (d @ UP) / f * focal


def resid(x):
    fx, ax, fy, ay, fz, az, eyeY = x
    out = []
    for (mx, my, mz), sx, sy in markers + PLAYER:
        world = np.array([fx * mx + ax, fy * my + ay, fz * mz + az]) * PPB
        pos = world + np.array([0, 0, 3.2 * 0 + 0])  # player at origin; z toward camera
        pos = pos + np.array([0, 0, 0])
        px_, py_ = project(pos - np.array([0, 0, 0]) + np.array([0, 0, 0]))
        out += [px_ - sx, py_ - sy]
    # eye height enters via CAM offset: redo with cam
    return out


def resid2(x):
    fx, ax, fy, ay, fz, az, eyeY = x
    cam = np.array([0.0, eyeY, 3.2])
    out = []
    for (mx, my, mz), sx, sy in markers + PLAYER:
        world = np.array([fx * mx + ax, fy * my + ay, fz * mz + az]) * PPB
        d = world - cam
        f = d @ FWD
        px_ = 640 + (d @ RIGHT) / f * focal
        py_ = 360 - (d @ UP) / f * focal
        out += [px_ - sx, py_ - sy]
    return out


best = None
for pairing in (1, -1):  # +1: upper pair is A/C (my=2); -1: upper pair is D/B (my=14)
    for flipx in (1, -1):  # which of the upper pair is mx=2
        ms = []
        up = [(2, 2, 2), (14, 2, 2)] if pairing == 1 else [(2, 14, 14), (14, 14, 14)]
        lo = [(2, 14, 14), (14, 14, 14)] if pairing == 1 else [(2, 2, 2), (14, 2, 2)]
        if flipx == -1:
            up = up[::-1]
            lo = lo[::-1]
        ms = [(up[0], 626.6, 415.9), (up[1], 652.4, 415.9),
              (lo[0], 624.8, 457.5), (lo[1], 654.2, 457.5)]
        globals()['markers'] = ms
        sol = least_squares(resid2, [0.7, -5, -1.2, 30, 0.7, 5, 2.9],
                           bounds=([-3, -40, -3, -60, -3, -40, 0], [3, 40, 3, 60, 3, 40, 6]),
                           xtol=1e-15, ftol=1e-15)
        if best is None or sol.cost < best[0].cost:
            best = (sol, pairing, flipx, list(ms))

sol, pairing, flipx, ms = best
fx, ax, fy, ay, fz, az, eyeY = sol.x
print(f'x: world_x = {fx:.4f}*mx + {ax:.2f}   (player px)')
print(f'y: world_y = {fy:.4f}*my + {ay:.2f}   (player px; head centre 28, feet 0)')
print(f'z: world_z = {fz:.4f}*mz + {az:.2f}   (player px; +z toward camera=front)')
print(f'eye height {eyeY:.3f} blocks (cam at player+ (0, {eyeY:.2f}, 3.2))')
print()
print('Marker predicted vs measured:')
for (mp, sx, sy) in ms:
    world = np.array([fx * mp[0] + ax, fy * mp[1] + ay, fz * mp[2] + az]) * PPB
    d = world - np.array([0, eyeY, 3.2])
    f = d @ FWD
    px_ = 640 + (d @ RIGHT) / f * focal
    py_ = 360 - (d @ UP) / f * focal
    print(f'  model {mp}: predicted ({px_:.1f},{py_:.1f}) measured ({sx},{sy})')

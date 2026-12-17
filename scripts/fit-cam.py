#!/usr/bin/env python3
"""Numerically fit the spectator camera (eye offset, fov) from the measured
player screen position: head top 398, feet 490, player 92px (32 player px)."""
import math
import numpy as np
from scipy.optimize import least_squares

CAM_POS = np.array([0.5, 0.0, 3.7])   # tp target relative to wearer feet (y = +1.75)
YAW, PITCH = 180.0, 8.0
H, W = 720, 1280
MEAS = {'head': 398.0, 'feet': 490.0}


def screen_y(world_y, eye_off, fov, dist_z=3.2):
    eye = CAM_POS + np.array([0.0, eye_off, 0.0])
    p = np.array([0.0, world_y, 0.0])
    d = p - eye
    yr, pr = math.radians(YAW), math.radians(PITCH)
    fwd = np.array([-math.sin(yr) * math.cos(pr), -math.sin(pr), math.cos(yr) * math.cos(pr)])
    up = np.cross(np.array([-math.cos(yr), 0, -math.sin(yr)]), fwd)
    f = d @ fwd
    focal = (H / 2) / math.tan(math.radians(fov / 2))
    return 360 - (d @ up) / f * focal


def resid(x):
    eye_off, fov = x
    head = screen_y(1.875, eye_off, fov)
    feet = screen_y(0.0, eye_off, fov)
    return [head - MEAS['head'], feet - MEAS['feet']]


sol = least_squares(resid, [1.62, 110.0], bounds=([0, 60], [3, 140]))
eye_off, fov = sol.x
print(f'fit: eye offset {eye_off:.3f} blocks, fov {fov:.2f} deg, residual {sol.fun}')
head = screen_y(1.875, eye_off, fov)
feet = screen_y(0.0, eye_off, fov)
print(f'predicted head top {head:.1f} (measured 398), feet {feet:.1f} (measured 490)')
pp = (feet - head) / 32
print(f'px per player-model px: {pp:.4f}')
# probe cube: 16 model units measured 38 px wide -> per-unit
print(f'probe: 16 units = 38 px -> {38/pp:.2f} player px per 16 units -> {38/pp/16:.4f} per unit')
# also solve where a model point lands given the earlier probe measures

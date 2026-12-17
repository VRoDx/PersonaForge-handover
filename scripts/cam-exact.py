#!/usr/bin/env python3
"""Exact camera projection of the wearer (known rig params), then measure wing pixels.

Camera: front (0,1.75,3.2) yaw180 pitch8; back (0,1.75,-3.2) yaw0 pitch8;
left (3.2,1.5,0) yaw90 pitch6; right (-3.2,1.5,0) yaw-90 pitch6. FOV 70 vert, 1280x720.
Wearer at origin facing +Z (south). Player model: 32px * 0.9375/16 = 1.875 blocks tall.
"""
import math
import numpy as np
from PIL import Image

VIEWS = {
    'front': ((0, 1.75, 3.2), 180, 8),
    'back': ((0, 1.75, -3.2), 0, 8),
    'left': ((3.2, 1.5, 0), 90, 6),
    'right': ((-3.2, 1.5, 0), -90, 6),
}

SCALE = 0.9375 / 16.0  # blocks per player px


def project(world, view, fov=110.0):
    cam_rel, yaw, pitch = VIEWS[view]
    yr, pr = math.radians(yaw), math.radians(pitch)
    fwd = np.array([-math.sin(yr) * math.cos(pr), -math.sin(pr), math.cos(yr) * math.cos(pr)])
    right = np.array([-math.cos(yr), 0, -math.sin(yr)])
    up = np.cross(right, fwd)
    d = np.asarray(world, float) - np.array(cam_rel, float)
    f = d @ fwd
    H = 720
    focal = (H / 2) / math.tan(math.radians(fov / 2))
    sx = 640 + (d @ right) / f * focal
    sy = 360 - (d @ up) / f * focal
    return sx, sy, f


def player_pts():
    """Key points of the player model in world blocks: feet(0), knee(12), shoulder(24),
    head top(32), body edges (±4px), arm edges (±8px). x = world east; player faces +Z.
    Player right hand = west = -X. px coords: world_x = -px_x (see sim-head)."""
    out = {}
    for name, (px, py) in {
        'feet': (0, 0), 'knee': (0, 12), 'hip': (0, 18), 'shoulder': (0, 24),
        'neck': (0, 24.5), 'headcentre': (0, 28), 'headtop': (0, 32),
        'armL': (8, 18), 'armR': (-8, 18), 'bodyL': (4, 18), 'bodyR': (-4, 18),
    }.items():
        out[name] = (-px * SCALE, py * SCALE, 0.0)  # x flip; z=0 centre plane
    return out


for view in VIEWS:
    pts = player_pts()
    proj = {k: project(v, view)[:2] for k, v in pts.items()}
    print(view, {k: (round(v[0]), round(v[1])) for k, v in proj.items()})

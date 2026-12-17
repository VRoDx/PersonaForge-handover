#!/usr/bin/env python3
"""Overlay the PREDICTED head-slot model elements on a real capture using a
pixel calibration (feet y, head-top y, centre x). Draws element wireframes."""
import json, math, sys, zipfile
import numpy as np
from PIL import Image, ImageDraw

PACK = '/home/z/my-project/mc-test/server/plugins/Oraxen/pack/pack.zip'


def rot_y(a, p, o):
    x, y, z = p[0]-o[0], p[1]-o[1], p[2]-o[2]
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return (x*c + z*s + o[0], y + o[1], -x*s + z*c + o[2])


def rot_z(a, p, o):
    x, y, z = p[0]-o[0], p[1]-o[1], p[2]-o[2]
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return (x*c - y*s + o[0], x*s + y*c + o[1], z + o[2])


def rot_x(a, p, o):
    x, y, z = p[0]-o[0], p[1]-o[1], p[2]-o[2]
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return (x + o[0], y*c - z*s + o[1], y*s + z*c + o[2])


def elem_corners(e):
    (x0, y0, z0), (x1, y1, z1) = e['from'], e['to']
    pts = [(x0, y0, z0), (x1, y0, z0), (x0, y1, z0), (x1, y1, z0),
           (x0, y0, z1), (x1, y0, z1), (x0, y1, z1), (x1, y1, z1)]
    rot = e.get('rotation')
    if rot and isinstance(rot, dict):
        o = rot['origin']
        for p in pts:
            if rot.get('x'): p = rot_x(rot['x'], p, o)
            if rot.get('y'): p = rot_y(rot['y'], p, o)
            if rot.get('z'): p = rot_z(rot['z'], p, o)
        pts = [tuple(p) for p in pts]
    return pts


def overlay(cid, shot, out, feet_y, headtop_y, cx, view_is_front):
    z = zipfile.ZipFile(PACK)
    m = json.loads(z.read(f'assets/minecraft/models/persona/{cid}.json'))
    hd = m.get('display', {}).get('head', {})
    t = hd.get('translation', [0, 0, 0])
    s = hd.get('scale', [1, 1, 1])[0]
    pp = (feet_y - headtop_y) / 32.0
    img = Image.open(shot).convert('RGB')
    d = ImageDraw.Draw(img, 'RGBA')
    # player silhouette
    for name, (x0, y0, z0, x1, y1, z1) in {
        'head': (-4, 24, -4, 4, 32, 4), 'body': (-4, 12, -2, 4, 24, 2),
        'armL': (4, 12, -2, 8, 24, 2), 'armR': (-8, 12, -2, -4, 24, 2),
        'legL': (0, 0, -2, 4, 12, 2), 'legR': (-4, 0, -2, 0, 12, 2)}.items():
        pts = [(x, y, zz) for x in (x0, x1) for y in (y0, y1) for zz in (z0, z1)]
        sp = [(cx + (p[0]*pp if view_is_front else p[0]*pp), feet_y - p[1]*pp) for p in pts]
        for i in range(4):
            d.line([sp[i], sp[i+4]], fill=(255, 220, 80, 150))
        d.polygon(sp[:4], outline=(255, 220, 80, 150))
        d.polygon(sp[4:], outline=(255, 220, 80, 150))
    # model elements: model px -> player px: player = (0,28,0) + 0.625*(v), v = (p-8)+t
    for i, e in enumerate(m.get('elements', [])):
        cs = elem_corners(e)
        pp_pts = []
        for p in cs:
            v = (np.array(p) - 8) * s + np.array(t)
            pl = np.array([0, 28, 0], float) + 0.625 * v
            sx = cx + pl[0] * pp
            sy = feet_y - pl[1] * pp
            pp_pts.append((sx, sy))
        col = (90, 200, 255, 220)
        for k in range(4):
            d.line([pp_pts[k], pp_pts[k+4]], fill=col)
            d.line([pp_pts[k], pp_pts[(k+1) % 4]], fill=col)
            d.line([pp_pts[k+4], pp_pts[(k+1) % 4 + 4]], fill=col)
        d.text(pp_pts[0], str(i), fill=(255, 255, 255, 255))
    img.save(out)
    print('saved', out)


if __name__ == '__main__':
    cid, shot, out = sys.argv[1], sys.argv[2], sys.argv[3]
    feet_y, headtop_y, cx = float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6])
    front = len(sys.argv) < 8 or sys.argv[7] != 'back'
    overlay(cid, shot, out, feet_y, headtop_y, cx, front)

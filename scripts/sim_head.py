#!/usr/bin/env python3
"""Simulate the head-slot rendering of a Java persona model from the QA camera views.

Uses the engine's documented transform (RESEARCH_REPORT.md):
  v      = Rxyz(display.rotation) * (display.scale * (p - 8)) + display.translation   (model units)
  player = (0, 28, 0) + 0.625 * v     (player px, neck pivot at 24, head centre 28)
  model -Z = player front, +X = player right (no mirroring)

Then projects player-space px onto the QA camera (wearer at origin facing +Z/south):
  camera at (dx, dy, dz) blocks, Minecraft yaw, pitch, FOV 70 (vertical), 1280x720.
"""
import json, math, sys, zipfile
import numpy as np
from PIL import Image, ImageDraw

PACK = '/home/z/my-project/mc-test/server/plugins/Oraxen/pack/pack.zip'

VIEWS = {  # rel camera pos (blocks, +Z in front), yaw (deg), pitch (deg)
    'front':       ((0, 1.75, 3.2), 180, 8),
    'close_front': ((0, 1.75, 2.0), 180, 8),
    'back':        ((0, 1.75, -3.2), 0, 8),
    'left':        ((3.2, 1.5, 0), 90, 6),
    'right':       ((-3.2, 1.5, 0), -90, 6),
    'top':         ((0, 3.4, 1.2), 180, 55),
}


def rot_euler(rx, ry, rz):
    """rotationXYZ = Rx * Ry * Rz (degrees)."""
    rx, ry, rz = map(math.radians, (rx, ry, rz))
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rx @ Ry @ Rz


def rot_zyx(rx, ry, rz):
    """rotationZYX = Rz * Ry * Rx (degrees) — element rotation order."""
    rx, ry, rz = map(math.radians, (rx, ry, rz))
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def elem_corners(e):
    (x0, y0, z0), (x1, y1, z1) = e['from'], e['to']
    pts = []
    for x in (x0, x1):
        for y in (y0, y1):
            for z in (z0, z1):
                pts.append([x, y, z])
    rot = e.get('rotation')
    if rot and isinstance(rot, dict):
        R = rot_zyx(rot.get('x', 0), rot.get('y', 0), rot.get('z', 0))
        o = np.array(rot['origin'], float)
        pts = [R @ (np.array(p) - o) + o for p in pts]
    return np.array(pts, float)


def model_to_player(pts, head_t, head_rot, head_sc):
    """model px -> player px (x, y, z), player feet at y=0, facing +Z (south)."""
    R = rot_euler(*head_rot) if head_rot else np.eye(3)
    out = []
    for p in pts:
        v = R @ (np.array(head_sc, float) * (p - 8)) + np.array(head_t, float)
        player = np.array([0, 28, 0], float) + 0.625 * v
        out.append(player)
    return np.array(out)


def project(pts_px, view):
    """player px -> screen. Wearer at origin, faces +Z (front). Camera at rel blocks."""
    cam_rel, yaw, pitch = VIEWS[view]
    # player px -> blocks: model rendered at 0.9375 scale => 16px block at 17.0667 player px
    SCALE = 0.9375 / 16.0
    b = pts_px.copy()
    b[:, 1] = b[:, 1] * SCALE
    b[:, [0, 2]] = b[:, [0, 2]] * SCALE
    # model -Z = player FRONT, model +X = player RIGHT => world = rotY(180) of model:
    # wearer faces world +Z (south); front = +Z, right hand = world -X (west)
    world = b.copy()
    world[:, 0] = -b[:, 0]
    world[:, 2] = -b[:, 2]
    cam = np.array(cam_rel, float)
    d = world - cam
    # Minecraft camera: yaw=0 faces +Z. View dir for yaw: ( -sin(yaw), 0, cos(yaw) ) with MC yaw convention
    yr, pr = math.radians(yaw), math.radians(pitch)
    fwd = np.array([-math.sin(yr) * math.cos(pr), -math.sin(pr), math.cos(yr) * math.cos(pr)])
    right = np.array([-math.cos(yr), 0, -math.sin(yr)])
    up = np.cross(right, fwd)
    f = d @ fwd
    # MC FOV 70 vertical -> focal from vertical: fov in MC is horizontal? Minecraft FOV is vertical-ish (it's actually vertical). Use 70deg vertical.
    H = 720
    focal_v = (H / 2) / math.tan(math.radians(70 / 2))
    # aspect 16:9 -> horizontal focal same px-per-unit? For projection use vertical focal for both (square px)
    sx = 640 + (d @ right) / f * focal_v
    sy = 360 - (d @ up) / f * focal_v
    return np.stack([sx, sy], 1), f


def draw_player(d, colour=(40, 200, 40)):
    """player silhouette boxes: head 24..32, body 12..24, arms/legs (player px, x right, z front +Z)."""
    boxes = {
        'head': (-4, 24, -4, 4, 32, 4),
        'body': (-4, 12, -2, 4, 24, 2),
        'armL': (4, 12, -2, 8, 24, 2), 'armR': (-8, 12, -2, -4, 24, 2),
        'legL': (0, 0, -2, 4, 12, 2), 'legR': (-4, 0, -2, 0, 12, 2),
    }
    return boxes


def render(cid, view, out, with_shot=None):
    z = zipfile.ZipFile(PACK)
    m = json.loads(z.read(f'assets/minecraft/models/persona/{cid}.json'))
    hd = m.get('display', {}).get('head', {})
    t = hd.get('translation', [0, 0, 0])
    r = hd.get('rotation', [0, 0, 0])
    s = hd.get('scale', [1, 1, 1])
    img = Image.open(with_shot).convert('RGB') if with_shot else Image.new('RGB', (1280, 720), (30, 40, 55))
    d = ImageDraw.Draw(img, 'RGBA')
    # player silhouette
    for name, b in draw_player(None).items():
        x0, y0, z0, x1, y1, z1 = b
        pts = []
        for x in (x0, x1):
            for y in (y0, y1):
                for zz in (z0, z1):
                    pts.append([x, y, zz])
        pp, f = project(np.array(pts, float), view)
        poly = [tuple(p) for p in pp]
        d.polygon(poly[:4], outline=(255, 220, 90, 160))
        d.polygon(poly[4:], outline=(255, 220, 90, 160))
        for i in range(4):
            d.line([tuple(pp[i]), tuple(pp[i + 4])], fill=(255, 220, 90, 160))
    # model elements
    for i, e in enumerate(m.get('elements', [])):
        cs = elem_corners(e)
        pp = model_to_player(cs, t, r, s)
        sp, f = project(pp, view)
        poly = [tuple(p) for p in sp]
        col = (80, 200, 255, 200)
        d.polygon(poly[:4], outline=col)
        d.polygon(poly[4:], outline=col)
        for j in range(4):
            d.line([tuple(sp[j]), tuple(sp[j + 4])], fill=col)
        d.text(tuple(sp[0]), str(i), fill=(255, 255, 255, 255))
    img.save(out)
    # print player-space extents
    allp = np.concatenate([model_to_player(elem_corners(e), t, r, s) for e in m.get('elements', [])])
    print(f'{cid} [{view}] player-px extents: x {allp[:,0].min():.1f}..{allp[:,0].max():.1f}  y {allp[:,1].min():.1f}..{allp[:,1].max():.1f}  z {allp[:,2].min():.1f}..{allp[:,2].max():.1f} (player: y 0..32, body z -2..2, front=+Z? see flip)')
    print(f'  saved {out}')


if __name__ == '__main__':
    cid = sys.argv[1]
    view = sys.argv[2]
    shot = sys.argv[3] if len(sys.argv) > 3 else None
    out = sys.argv[4] if len(sys.argv) > 4 else f'/tmp/render/sim_{cid}_{view}.png'
    render(cid, view, out, shot)

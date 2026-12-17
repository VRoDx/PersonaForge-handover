#!/usr/bin/env python3
"""PersonaForge QA — predict head-slot model placement and overlay on a capture.

Renders the Java item model (elements + display.head) in the player's pixel
frame using the vanilla head-slot convention (model centre 8,8,8 at head
centre y=28, 0.625 px per model unit, translation in model units), projects
the element boxes orthographically (side view: y vs z; back view: y vs x), and
draws the predicted boxes over a gameplay screenshot for direct comparison.

Usage: pf-model-overlay.py <cosmetic-id> <view=back|left> [screenshot.png]
"""
import json
import sys
import zipfile
from PIL import Image, ImageDraw

PACK = '/home/z/my-project/mc-test/server/plugins/Oraxen/pack/pack.zip'
# calibration: player head top in screen px, screen px per player px
HEAD_TOP_Y = 411.0
PX_PER_SRC = 3.72


def load_model(cid):
    z = zipfile.ZipFile(PACK)
    return json.loads(z.read(f'assets/minecraft/models/persona/{cid}.json'))


def corners(elem):
    (x0, y0, z0), (x1, y1, z1) = elem['from'], elem['to']
    return [(x0, y0, z0), (x1, y0, z0), (x0, y1, z0), (x1, y1, z0),
            (x0, y0, z1), (x1, y0, z1), (x0, y1, z1), (x1, y1, z1)]


def apply_rot(p, rot, origin):
    """Element rotation (Bedrock-style: about origin, then translate)."""
    if not rot:
        return p
    import math
    x, y, z = p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]
    ax, ay, az = rot['x'], rot['y'], rot['z']
    # ZYX order like MC (X then Y then Z applied... vanilla: Z*Y*X — approximate with all)
    a = math.radians(ax); b = math.radians(ay); c = math.radians(az)
    # rotate about x
    y, z = y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)
    # about y
    x, z = x * math.cos(b) + z * math.sin(b), -x * math.sin(b) + z * math.cos(b)
    # about z
    x, y = x * math.cos(c) - y * math.sin(c), x * math.sin(c) + y * math.cos(c)
    return (x + origin[0], y + origin[1], z + origin[2])


def model_to_player_px(pts, head_t):
    """model units -> player px (head slot): centre 8 -> head centre 28; 0.625 px/unit; + translation."""
    out = []
    for (x, y, z) in pts:
        px = 28 + (y + head_t[1] - 8) * 0.625
        pz = (z + head_t[2] - 8) * 0.625   # z: 0 = head centre depth
        pxx = (x + head_t[0] - 8) * 0.625
        out.append((pxx, px, pz))
    return out


def overlay(cid, view='back', shot=None, out='/tmp/pf-model-overlay.png'):
    m = load_model(cid)
    t = m.get('display', {}).get('head', {})
    tr = t.get('translation', [0, 0, 0])
    sc = t.get('scale', [1, 1, 1])[0]
    img = Image.open(shot).convert('RGB') if shot else Image.new('RGB', (1280, 720), (60, 70, 90))
    d = ImageDraw.Draw(img, 'RGBA')

    def src_to_screen(pxx, py, pz):
        # player px -> screen: head top (src y 32) at HEAD_TOP_Y; x: player centre x=0 at screen 655
        sx = 655 + pxx * PX_PER_SRC
        sy = HEAD_TOP_Y - (py - 32) * PX_PER_SRC
        return sx, sy

    for i, e in enumerate(m.get('elements', [])):
        origin = e.get('rotation', {}).get('origin') if isinstance(e.get('rotation'), dict) else None
        rot = e.get('rotation') if isinstance(e.get('rotation'), dict) else None
        cs = [apply_rot(p, rot, origin) for p in corners(e)]
        # display scale (element coords are already in model units; scale applied about model centre by MC)
        cs = [((p[0] - 8) * sc + 8, (p[1] - 8) * sc + 8, (p[2] - 8) * sc + 8) for p in cs]
        pp = model_to_player_px(cs, tr)
        screen = [src_to_screen(*p) for p in pp]
        xs = [s[0] for s in screen]; ys = [s[1] for s in screen]
        d.rectangle([min(xs), min(ys), max(xs), max(ys)], outline=(255, 40, 40, 255), width=2)
        d.text((min(xs) + 2, min(ys) - 12), f'e{i}', fill=(255, 255, 0, 255))
    img.save(out)
    # print numeric extents in source-px space
    ys_src = []
    for e in m.get('elements', []):
        origin = e.get('rotation', {}).get('origin') if isinstance(e.get('rotation'), dict) else None
        rot = e.get('rotation') if isinstance(e.get('rotation'), dict) else None
        cs = [apply_rot(p, rot, origin) for p in corners(e)]
        cs = [((p[0] - 8) * sc + 8, (p[1] - 8) * sc + 8, (p[2] - 8) * sc + 8) for p in cs]
        pp = model_to_player_px(cs, tr)
        ys_src += [p[1] for p in pp]
    print(f'{cid}: predicted src y span {min(ys_src):.1f}..{max(ys_src):.1f} '
          f'(head top=32, feet=0; translation={tr}, scale={sc})')


if __name__ == '__main__':
    cid = sys.argv[1]
    view = sys.argv[2] if len(sys.argv) > 2 else 'back'
    shot = sys.argv[3] if len(sys.argv) > 3 else None
    overlay(cid, view, shot)

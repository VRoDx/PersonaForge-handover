#!/usr/bin/env python3
"""Render frame0 of a texture with standard 64x64 skin box overlays (scaled by k)."""
from PIL import Image, ImageDraw
import sys

f = sys.argv[1]
img = Image.open(f).convert('RGBA')
W, H = img.size
k = W // 64 if W >= 64 else 1
frame = img.crop((0, 0, W, min(W, H))) if H > W else img
scale = max(1, 512 // frame.width)
big = frame.resize((frame.width * scale, frame.height * scale), Image.NEAREST)

bg = Image.new('RGBA', big.size, (40, 44, 60, 255))
bg.alpha_composite(big)
d = ImageDraw.Draw(bg)

BOXES = {
    'head': (0, 0, 32, 16), 'body': (16, 16, 40, 32), 'armR': (40, 16, 56, 32),
    'legR': (0, 16, 16, 32), 'bodyOv': (16, 32, 40, 48), 'armROv': (40, 32, 56, 48),
    'legROv': (0, 32, 16, 48), 'armL': (32, 48, 48, 64), 'legL': (16, 48, 32, 64),
    'armLOv': (48, 48, 64, 64), 'legLOv': (0, 48, 16, 64),
}
COLORS = {'head': 'red', 'body': 'lime', 'armR': 'cyan', 'armL': 'magenta', 'legR': 'yellow', 'legL': 'orange'}
for name, (x0, y0, x1, y1) in BOXES.items():
    c = COLORS.get(name[:4], 'white')
    d.rectangle([x0*k*scale, y0*k*scale, x1*k*scale - 1, y1*k*scale - 1], outline=c, width=1)
    d.text((x0*k*scale + 2, y0*k*scale + 2), name, fill=c)

out = f.replace('.png', '_boxes.png')
bg.save(out)
print(out, bg.size)

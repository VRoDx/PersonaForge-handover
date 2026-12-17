#!/usr/bin/env python3
"""Render texture with a plain grid every 16 texels + labels, full sheet, to read the layout visually."""
from PIL import Image, ImageDraw
import sys

for f in sys.argv[1:]:
    img = Image.open(f).convert('RGBA')
    W, H = img.size
    scale = max(1, 900 // W)
    big = img.resize((W * scale, H * scale), Image.NEAREST)
    bg = Image.new('RGBA', big.size, (40, 44, 60, 255))
    bg.alpha_composite(big)
    d = ImageDraw.Draw(bg)
    for x in range(0, W + 1, 16):
        c = (255, 80, 80, 255) if x % 64 == 0 else (120, 130, 160, 255)
        d.line([(x * scale, 0), (x * scale, H * scale)], fill=c, width=1)
    for y in range(0, H + 1, 16):
        c = (255, 80, 80, 255) if y % 64 == 0 else (120, 130, 160, 255)
        d.line([(0, y * scale), (W * scale, y * scale)], fill=c, width=1)
    for x in range(0, W, 64):
        for y in range(0, H, 64):
            d.text((x * scale + 2, y * scale + 2), f'{x},{y}', fill=(255, 255, 0, 255))
    out = f.replace('.png', '_grid.png')
    bg.save(out)
    print(out, bg.size)

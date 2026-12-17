#!/usr/bin/env python3
"""Extract tile 0 (top-left 64x64) of each body.png and upscale 8x with 8px grid for panel reading."""
from PIL import Image, ImageDraw
import sys

for f in sys.argv[1:]:
    img = Image.open(f).convert('RGBA')
    tile = img.crop((0, 0, 64, 64))
    s = 8
    big = tile.resize((512, 512), Image.NEAREST)
    bg = Image.new('RGBA', big.size, (40, 44, 60, 255))
    bg.alpha_composite(big)
    d = ImageDraw.Draw(bg)
    for x in range(0, 65, 8):
        c = (255, 60, 60, 255) if x % 16 == 0 else (110, 120, 150, 255)
        d.line([(x * s, 0), (x * s, 512)], fill=c, width=1)
        d.line([(0, x * s), (512, x * s)], fill=c, width=1)
    for x in range(0, 64, 16):
        for y in range(0, 64, 16):
            d.text((x * s + 2, y * s + 2), f'{x},{y}', fill=(255, 255, 0, 255))
    out = f.replace('.png', '_tile0.png')
    bg.save(out)
    print(out)

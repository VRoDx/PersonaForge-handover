#!/usr/bin/env python3
"""Upscale baked armor layers and source textures for visual comparison."""
from PIL import Image
import os

F = '/home/z/my-project/scripts/diag-out/'
pairs = [
    ('vintage_black_jeans', 'layer2', 'src_body'),
    ('cosmic_galaxy_void_neon_trousers', 'layer1', 'src_cosmic_galaxy_void_neon_trousers_body'),
    ('rgb_tattoo', 'layer1', 'src_body'),
    ('flaming_skull_shirt', 'layer1', 'src_flaming_skull_shirt'),
    ('robot_gloves', 'layer1', 'src_texture'),
    ('black_tie_suit_top', 'layer1', 'src_body'),
    ('ducky_pajamas', 'layer2', 'src_body'),
    ('dark_shadow_legs', 'layer2', 'src_texture'),
]
for name, layer, src in pairs:
    lp, sp = f'{F}{name}_{layer}.png', f'{F}{name}_{src}.png'
    if not (os.path.exists(lp) and os.path.exists(sp)):
        continue
    L, S = Image.open(lp).convert('RGBA'), Image.open(sp).convert('RGBA')
    # source: take frame 0 (top-left frameW x frameH square-ish)
    fw = 128 if S.width % 128 == 0 else S.width
    fh = 128 if S.height >= 128 and S.height % 64 == 0 else S.height
    frame = S.crop((0, 0, 128, 128)) if S.width >= 128 and S.height >= 128 else S
    scale = 4
    Lb = L.resize((L.width * scale, L.height * scale), Image.NEAREST)
    Sb = frame.resize((frame.width * scale, frame.height * scale), Image.NEAREST)
    W = max(Lb.width, Sb.width) + 20
    H = Lb.height + Sb.height + 60
    canvas = Image.new('RGBA', (W, H), (40, 44, 60, 255))
    canvas.paste(Sb, (10, 30), Sb)
    canvas.paste(Lb, (10, Sb.height + 40), Lb)
    from PIL import ImageDraw
    d = ImageDraw.Draw(canvas)
    d.text((10, 5), f'{name}  TOP=source frame0  BOTTOM=baked armor layer', fill=(255, 255, 120, 255))
    out = f'{F}cmp_{name}.png'
    canvas.save(out)
    print(out, canvas.size)

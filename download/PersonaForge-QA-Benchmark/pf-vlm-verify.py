#!/usr/bin/env python3
"""PersonaForge QA — VLM verification pass (Stage 7).

Builds standardized montages per cosmetic and inspects them with the VLM:
  1. views-vs-gif: 4 in-game views vs 4 reference GIF frames (appearance/structure)
  2. animation: Java frames across >=1 cycle vs GIF frames at matching phases

Usage: pf-vlm-verify.py <cosmetic-folder-name-snake> [--anim]
Writes: qa/cosmetics/<id>/reports/vlm-views.txt, vlm-anim.txt
"""
import glob
import json
import os
import subprocess
import sys
import time
from PIL import Image

QA = '/home/z/my-project/PersonaForge-qa/qa'
TMP = '/tmp/pf-vlm'


def crop_player(im):
    """Tight crop around the player (VLM-verified position: x 540-780, y 370-570 in 1280x720)."""
    return im.crop((520, 350, 800, 600))


def tile(imgs, cols, size, labels=None):
    rows = (len(imgs) + cols - 1) // cols
    W, H = size
    canvas = Image.new('RGB', (cols * W, rows * H + (18 if labels else 0) * rows), (24, 24, 28))
    from PIL import ImageDraw
    d = ImageDraw.Draw(canvas)
    for i, im in enumerate(imgs):
        im = im.convert('RGB').resize((W, H))
        x, y = (i % cols) * W, (i // cols) * (H + (18 if labels else 0))
        canvas.paste(im, (x, y + (18 if labels else 0)))
        if labels:
            d.text((x + 4, y + 3), labels[i], fill=(255, 255, 120))
    return canvas


def zai_vision(prompt, images, retries=2):
    cmd = ['z-ai', 'vision', '-p', prompt]
    for i in images:
        cmd += ['-i', i]
    last = ''
    for attempt in range(retries + 1):
        try:
            out = subprocess.run(cmd, capture_output=True, text=True, timeout=300).stdout
            i = out.find('{')
            if i >= 0:
                d = json.loads(out[i:])
                content = d['choices'][0]['message']['content']
                if content and 'VLM_PARSE_FAIL' not in content[:40]:
                    return content
            last = out[:300]
        except Exception as e:
            last = str(e)
        time.sleep(8)
    return 'VLM_PARSE_FAIL: ' + last.replace('\n', ' ')[:200]


VIEWS_PROMPT = """You are a senior Minecraft 3D cosmetic inspector comparing the ORIGINAL Bedrock cosmetic (top row: 4 reference GIF frames from different angles) against the CONVERTED Java result (bottom row: 4 real Minecraft Java client screenshots — front, back, left, right views of the same player wearing it).

Cosmetic: {name} | Plugin: Oraxen 1.220.1 | Minecraft Java 1.21.11 (real client).

Determine and answer concisely, numbered:
1. Is the same cosmetic present in the Java screenshots (not just the player)?
2. Geometry: same overall shape/structure/proportions? Any missing or extra parts? Anything floating, buried, clipped, or mispositioned?
3. Texture: does the paint/pattern/palette match the reference on the visible parts? Any UV scrambling, stretching, checkerboard (missing texture), or wrong colors?
4. Attachment: is it worn on the right body region (head/back/chest/arms/legs/feet) at the right offset?
5. For each difference found, state: view, affected part, severity (critical/major/minor), and whether it could be a renderer difference instead of a conversion defect.
6. VERDICT line at the end: one of PASS (faithful within renderer limits), PARTIAL (works but with visible differences), FAIL (broken/missing).

Do not invent visual information. If a region is too small to judge, say UNVERIFIED."""


ANIM_PROMPT = """You are a senior Minecraft animation and 3D cosmetic inspector.

Top row: reference GIF frames of the original Bedrock cosmetic at successive animation phases (left to right).
Bottom row: real Minecraft Java client frames captured at successive times from an actual gameplay recording (left to right, spanning two animation cycles).

Cosmetic: {name} | Plugin: Oraxen 1.220.1 | Game: Minecraft Java 1.21.11 real client.

Determine:
1. Is the cosmetic's animation actually playing in the Java frames (colors/pattern changing over time), or frozen?
2. Do the animated parts match the reference (same regions change, same kind of change — color cycling, glow, shimmer)?
3. Is the animation speed/plausible cycle consistent with the reference?
4. Does it loop cleanly (first and last Java frames show a similar state)?
5. Any frozen parts, snapping, flicker, or missing animated elements?
6. For every detected difference: exact frame, affected component, severity.
7. VERDICT line: ANIM_PASS, ANIM_PARTIAL, ANIM_FAIL, or ANIM_STATIC_IN_JAVA (reference animates but Java does not).

Do not invent missing visual information. If a frame cannot be reliably inspected, mark it UNVERIFIED. Distinguish rendering-engine differences from actual conversion defects."""


def main():
    sid = sys.argv[1]
    want_anim = '--anim' in sys.argv
    base = os.path.join(QA, 'cosmetics', sid)
    os.makedirs(TMP, exist_ok=True)
    result = json.load(open(os.path.join(base, 'reports', 'result.json')))
    name = result['cosmetic']

    # --- views montage ---
    views = ['front', 'back', 'left', 'right']
    game_imgs = [crop_player(Image.open(os.path.join(base, 'screenshots', f'oraxen-{sid}-{v}.png'))) for v in views]
    gifdir = os.path.join(base, 'frame-comparisons', 'gif-frames')
    gfiles = sorted(glob.glob(os.path.join(gifdir, 'f*.png')))
    # pick 4 gif frames spread across the orbit
    idxs = [int(len(gfiles) * f) for f in (0.05, 0.3, 0.55, 0.8)]
    gif_imgs = [Image.open(gfiles[i]) for i in idxs]
    top = tile(gif_imgs, 4, (260, 380), [f'REF {i}' for i in range(4)])
    bot = tile(game_imgs, 4, (280, 250), ['JAVA front', 'JAVA back', 'JAVA left', 'JAVA right'])
    canvas = Image.new('RGB', (1280, 250 * 2 + 40), (24, 24, 28))
    canvas.paste(top, (0, 0))
    canvas.paste(bot, (0, 290))
    m1 = os.path.join(TMP, f'{sid}-views.jpg')
    canvas.resize((1024, 800)).save(m1, quality=88)
    out1 = zai_vision(VIEWS_PROMPT.format(name=name), [m1])
    with open(os.path.join(base, 'reports', 'vlm-views.txt'), 'w') as f:
        f.write(out1)
    print('VIEWS:', out1[:400])

    if want_anim:
        jf = sorted(glob.glob(os.path.join(base, 'animation-analysis', 'java-frames', 'v*.png')))
        # frames spanning 2 cycles: first, +25%, +50%, +75% of the recording
        picks = [jf[0], jf[len(jf) // 4], jf[len(jf) // 2], jf[3 * len(jf) // 4]]
        # gif phases: 0, 25, 50, 75%
        gp = [gfiles[int(len(gfiles) * f)] for f in (0.02, 0.27, 0.52, 0.77)]
        top = tile([Image.open(p) for p in gp], 4, (280, 250), ['REF t0', 'REF t1', 'REF t2', 'REF t3'])
        bot = tile([crop_player(Image.open(p)) for p in picks], 4, (280, 250), ['JAVA t0', 'JAVA t1', 'JAVA t2', 'JAVA t3'])
        canvas = Image.new('RGB', (1280, 440 * 2 + 40), (24, 24, 28))
        canvas.paste(top, (0, 0))
        canvas.paste(bot, (0, 290))
        m2 = os.path.join(TMP, f'{sid}-anim.jpg')
        canvas.resize((1024, 800)).save(m2, quality=88)
        out2 = zai_vision(ANIM_PROMPT.format(name=name), [m2])
        with open(os.path.join(base, 'reports', 'vlm-anim.txt'), 'w') as f:
            f.write(out2)
        print('ANIM:', out2[:400])


if __name__ == '__main__':
    main()

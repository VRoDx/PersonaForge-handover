#!/usr/bin/env python3
"""PersonaForge QA — post-hoc deterministic animation analysis (v3, hue-based).

The v2 changed-pixel detector was contaminated by drifting clouds and the
player's idle sway (both change pixels but not HUE). This version tracks the
circular mean hue of saturated pixels in the player region across video
frames: Bedrock texture cycling (RGB/glow effects) rotates or pulses the hue,
which world animation cannot fake.

Writes animation-analysis/deterministic-v3.json and updates result.json.
"""
import glob
import json
import math
import os
import sys
from PIL import Image
import numpy as np

QA = '/home/z/my-project/PersonaForge-qa/qa'
# generous player+cosmetic region in the 1280x720 front-view capture
REGION = (300, 300, 1000, 680)
BARE_FRONT = os.path.join(QA, 'screenshots', 'bare', 'bare-front.png')


def bare_mask():
    """Player+cosmetic mask = pixels differing from the bare-player capture (kills grass/sky/clouds)."""
    bare = np.asarray(Image.open(BARE_FRONT).convert('RGB')).astype(np.int16)
    def mask_of(im):
        a = np.asarray(im.convert('RGB')).astype(np.int16)
        d = np.abs(a - bare).sum(axis=2)
        return d > 70
    return mask_of


def frame_signals(im, mask_of, top_n=220):
    """Circular hue + brightness stats of the TOP-N most saturated player/cosmetic pixels.

    RGB-cycle accents are far more saturated than skin/clothes, so ranking by
    saturation isolates the animated accents from the constant body pixels.
    Returns (hue_rad, mean_v, n).
    """
    m0 = mask_of(im)
    a = np.asarray(im.convert('HSV')).astype(np.float32)
    sub_h = a[REGION[1]:REGION[3], REGION[0]:REGION[2], 0]
    sub_s = a[REGION[1]:REGION[3], REGION[0]:REGION[2], 1]
    sub_v = a[REGION[1]:REGION[3], REGION[0]:REGION[2], 2]
    mreg = m0[REGION[1]:REGION[3], REGION[0]:REGION[2]]
    s = np.where(mreg, sub_s, -1).ravel()
    h = sub_h.ravel()
    v = sub_v.ravel()
    n = min(top_n, int((s > 0).sum()))
    if n < 20:
        return None, None, n
    idx = np.argpartition(s, -n)[-n:]
    ang = h[idx] * (2 * math.pi / 255.0)
    return (math.atan2(float(np.sin(ang).mean()), float(np.cos(ang).mean())),
            float(v[idx].mean()), n)


def analyze(sid):
    base = os.path.join(QA, 'cosmetics', sid)
    res_p = os.path.join(base, 'reports', 'result.json')
    if not os.path.exists(res_p):
        return None
    res = json.load(open(res_p))
    files = sorted(glob.glob(os.path.join(base, 'animation-analysis', 'java-frames', 'v*.png')))
    if len(files) < 8:
        return None
    hues, vals, counts, bad = [], [], [], 0
    mask_of = bare_mask() if os.path.exists(BARE_FRONT) else (lambda im: np.ones((720, 1280), bool))
    for f in files:
        h, vv, n = frame_signals(Image.open(f), mask_of)
        hues.append(h)
        vals.append(vv)
        counts.append(n)
        if h is None:
            bad += 1
    hv = [h for h in hues if h is not None]
    if len(hv) < len(files) * 0.6:
        v3 = {'liveness': 'NO_SIGNAL', 'frames': len(files), 'framesWithSaturation': len(hv)}
    else:
        # circular variance of hue + periodicity of hue time-series
        ang = np.array(hv)
        sin, cos = np.sin(ang), np.cos(ang)
        R = math.hypot(float(sin.mean()), float(cos.mean()))
        circ_var = 1.0 - R  # 0 = constant hue, 1 = fully spread
        x = sin + cos
        x = x - x.mean()
        ac_best, best_lag, ac_at_exp = 0.0, 0, None
        exp_lag = None
        exp_ms = res.get('expectedCycleMs') or None
        fps = 10.0
        if exp_ms:
            exp_lag = max(1, int(round((exp_ms / 1000.0) * fps)))
        for lag in range(1, min(len(x) - 2, 60)):
            num = float((x[:-lag] * x[lag:]).sum())
            den = float(np.sqrt((x[:-lag] ** 2).sum() * (x[lag:] ** 2).sum()))
            ac = num / den if den > 0 else 0
            if ac > ac_best:
                ac_best, best_lag = ac, lag
        if exp_lag and exp_lag < len(x) - 2:
            num = float((x[:-exp_lag] * x[exp_lag:]).sum())
            den = float(np.sqrt((x[:-exp_lag] ** 2).sum() * (x[exp_lag:] ** 2).sum()))
            ac_at_exp = num / den if den > 0 else 0.0
        # hue spread over time: max pairwise angular distance
        spread = 0.0
        for i in range(0, len(ang), max(1, len(ang) // 12)):
            for j in range(i + 1, len(ang), max(1, len(ang) // 12)):
                d = abs(ang[i] - ang[j]) % (2 * math.pi)
                spread = max(spread, min(d, 2 * math.pi - d))
        # brightness pulse of the same accent pixels (glow/flicker effects)
        vv = [v for v in vals if v is not None]
        v_arr = np.array(vv)
        v_rel_std = float(v_arr.std() / v_arr.mean()) if len(vv) else 0.0
        # periodicity of the brightness series
        vb = v_arr - v_arr.mean()
        vac_best = 0.0
        for lag in range(1, min(len(vb) - 2, 60)):
            num = float((vb[:-lag] * vb[lag:]).sum())
            den = float(np.sqrt((vb[:-lag] ** 2).sum() * (vb[lag:] ** 2).sum()))
            if den > 0:
                vac_best = max(vac_best, num / den)
        pulse = v_rel_std > 0.06 and vac_best > 0.25
        hue_liveness = 'ANIMATED_HUE' if (circ_var > 0.02 and spread > 0.6) else ('SUBTLE_HUE' if circ_var > 0.005 else None)
        liveness = hue_liveness or ('ANIMATED_BRIGHTNESS' if pulse else ('SUBTLE_BRIGHTNESS' if v_rel_std > 0.03 else 'STATIC'))
        v3 = {
            'liveness': liveness,
            'circularVariance': round(circ_var, 4),
            'hueSpreadRad': round(spread, 3),
            'brightnessRelStd': round(v_rel_std, 4),
            'brightnessAutocorr': round(vac_best, 3),
            'autocorrBest': round(ac_best, 3),
            'autocorrAtExpected': round(ac_at_exp, 3) if ac_at_exp is not None else None,
            'estCycleMs': round(best_lag / fps * 1000) if best_lag else None,
            'expectedCycleMs': exp_ms,
            'frames': len(files),
        }
    res.setdefault('animDeterministic', {})['v3'] = v3
    with open(res_p, 'w') as f:
        json.dump(res, f, indent=1)
    with open(os.path.join(base, 'animation-analysis', 'deterministic-v3.json'), 'w') as f:
        json.dump(v3, f, indent=1)
    return v3


def main():
    ids = sys.argv[1:] or sorted(os.listdir(os.path.join(QA, 'cosmetics')))
    for sid in ids:
        v3 = analyze(sid)
        if v3:
            print(f"{sid:40} {v3['liveness']:13} circVar={v3.get('circularVariance')} spread={v3.get('hueSpreadRad')} acExp={v3.get('autocorrAtExpected')}")


if __name__ == '__main__':
    main()

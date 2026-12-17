#!/usr/bin/env python3
"""PersonaForge QA — VLM trailing driver.

Processes every cosmetic that has a completed capture (result.json) but no VLM
report yet. Runs views + animation montages through the VLM with the strict
inspection prompts. Safe to run while the capture batch is still working:
it only touches cosmetics whose reports/result.json already exists.

Usage: pf-vlm-driver.py [--loop]   (loop keeps polling for new captures)
"""
import json
import os
import subprocess
import sys
import time

QA = '/home/z/my-project/PersonaForge-qa/qa'
DRIVER = '/home/z/my-project/scripts/pf-vlm-verify.py'


def done(sid):
    base = os.path.join(QA, 'cosmetics', sid)
    return (os.path.exists(os.path.join(base, 'reports', 'vlm-views.txt'))
            and os.path.exists(os.path.join(base, 'reports', 'vlm-anim.txt')))


def pending():
    out = []
    for sid in sorted(os.listdir(os.path.join(QA, 'cosmetics'))):
        base = os.path.join(QA, 'cosmetics', sid)
        rp = os.path.join(base, 'reports', 'result.json')
        if not os.path.exists(rp):
            continue
        res = json.load(open(rp))
        anim = '--anim' if res.get('animatedTexture') else ''
        if not done(sid):
            out.append((sid, anim))
    return out


def run_one(sid, anim):
    cmd = ['python3', DRIVER, sid]
    if anim:
        cmd.append('--anim')
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    ok = done(sid)
    print(f"{sid}: {'OK' if ok else 'INCOMPLETE'} (rc={r.returncode})", flush=True)
    if not ok:
        print(r.stdout[-500:], r.stderr[-300:], flush=True)


def main():
    loop = '--loop' in sys.argv
    while True:
        todo = pending()
        if not todo:
            if not loop:
                break
            time.sleep(30)
            continue
        for sid, anim in todo:
            try:
                run_one(sid, anim)
            except subprocess.TimeoutExpired:
                print(f'{sid}: VLM TIMEOUT', flush=True)
            except Exception as e:
                print(f'{sid}: ERROR {e}', flush=True)
        if not loop:
            break


if __name__ == '__main__':
    main()

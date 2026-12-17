#!/usr/bin/env python3
"""Retry failed VLM reports slowly, one call at a time with long backoff."""
import json
import os
import subprocess
import sys
import time

QA = '/home/z/my-project/PersonaForge-qa/qa'
DRIVER = '/home/z/my-project/scripts/pf-vlm-verify.py'


def pending():
    out = []
    for sid in sorted(os.listdir(os.path.join(QA, 'cosmetics'))):
        base = os.path.join(QA, 'cosmetics', sid)
        rp = os.path.join(base, 'reports', 'result.json')
        if not os.path.exists(rp):
            continue
        res = json.load(open(rp))
        if not os.path.exists(os.path.join(base, 'reports', 'vlm-views.txt')):
            out.append((sid, ''))
        elif res.get('animatedTexture') and not os.path.exists(os.path.join(base, 'reports', 'vlm-anim.txt')):
            out.append((sid, '--anim'))
    return out


def main():
    while True:
        todo = pending()
        if not todo:
            print('ALL DONE')
            return
        sid, flag = todo[0]
        cmd = ['python3', DRIVER, sid] + ([flag] if flag else [])
        print(f'running {sid} {flag} ...', flush=True)
        subprocess.run(cmd, capture_output=True, text=True, timeout=900)
        # verify
        base = os.path.join(QA, 'cosmetics', sid)
        target = 'vlm-anim.txt' if flag == '--anim' else 'vlm-views.txt'
        p = os.path.join(base, 'reports', target)
        if os.path.exists(p) and 'VLM_PARSE_FAIL' in open(p).read()[:100]:
            os.remove(p)
            print(f'{sid}{flag}: FAILED, backing off 120s', flush=True)
            time.sleep(120)
        else:
            print(f'{sid}{flag}: OK', flush=True)
            time.sleep(20)


if __name__ == '__main__':
    main()

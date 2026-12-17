#!/usr/bin/env python3
"""PersonaForge QA — camera rig: position the spectator observer client around the
wearer bot, capture named screenshots via x11grab, and optionally record video.

Usage:
  pf-stage.py shot <view> <name>     # move camera + take one screenshot
  pf-stage.py rec <view> <name> <seconds>  # move camera + record video
Views: front back left right top close_front walk
"""
import subprocess
import sys
import time
import os

RCON = ['python3', '/home/z/my-project/scripts/rcon.py', '127.0.0.1', '25575', 'personaforge-test']
SCREENSHOTS = '/home/z/my-project/PersonaForge-qa/qa/screenshots'
RECORDINGS = '/home/z/my-project/PersonaForge-qa/qa/recordings/oraxen'
OBSERVER = os.environ.get('PF_OBSERVER', 'QACam')

# view: (dx dy dz relative to wearer, yaw, pitch)
VIEWS = {
    # wearer faces +Z (south, yaw≈0); his face/front side points +Z
    'front':       ('~ ~1.75 ~3.2',   '180', '8'),
    'close_front': ('~ ~1.75 ~2.0',   '180', '8'),
    'back':        ('~ ~1.75 ~-3.2',  '0',   '8'),
    'left':        ('~3.2 ~1.5 ~',    '90',  '6'),   # east of wearer, facing west (v1 pos/yaw bug fixed)
    'right':       ('~-3.2 ~1.5 ~',   '-90', '6'),   # west of wearer, facing east
    'top':         ('~ ~3.4 ~1.2',    '180', '55'),
    'face':        ('~ ~1.72 ~1.55',  '180', '2'),
    'walk':        ('~ ~1.9 ~4.2',    '180', '12'),
}


def rcon(cmd):
    return subprocess.run(RCON + [cmd], capture_output=True, text=True, timeout=20).stdout.strip()


def move(view):
    rel, yaw, pitch = VIEWS[view]
    out = rcon(f'execute at PersonaWearer run tp {OBSERVER} {rel} {yaw} {pitch}')
    return out


def grab(path):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'x11grab',
                    '-video_size', '1280x720', '-i', ':99', '-frames:v', '1', path],
                   check=True, timeout=60)


def record(path, seconds):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'x11grab',
                    '-framerate', '15', '-video_size', '1280x720', '-i', ':99',
                    '-t', str(seconds), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path],
                   check=True, timeout=int(seconds) + 90)


if __name__ == '__main__':
    mode, view, name = sys.argv[1], sys.argv[2], sys.argv[3]
    print('tp:', move(view))
    time.sleep(3.5)
    if mode == 'shot':
        p = os.path.join(SCREENSHOTS, f'{name}.png')
        grab(p)
        print('screenshot:', p)
    elif mode == 'rec':
        seconds = sys.argv[4] if len(sys.argv) > 4 else '15'
        p = os.path.join(RECORDINGS, f'{name}.mp4')
        os.makedirs(RECORDINGS, exist_ok=True)
        record(p, int(seconds))
        print('video:', p)

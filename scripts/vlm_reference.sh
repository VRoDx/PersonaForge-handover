#!/usr/bin/env bash
# Phase 4 VLM pass — standardized behavior analysis of every reference GIF contact sheet.
OUT=/home/z/my-project/download/reference_profiles
PROMPT='This contact sheet shows 16 sampled frames of a Minecraft Bedrock player wearing a cosmetic item. Analyze it and answer with this exact structure (one line each):
MOVEMENT: <do model parts physically move between frames (flap/swing/rotate) or is the model static while only texture colors/shimmer change? describe briefly>
PLAYER: <standing still / walking / other>
POSITION: <where on the body is the cosmetic (head/back/chest/arms/legs/feet) and roughly how far it extends>
VISIBILITY: <visible from which angles (front/back/sides)? does it wrap around the body?>
ANIMATION: <what exactly animates: texture color cycling, glow pulsing, movement; is it a repeating loop? estimate the visual cycle>'
cd "$OUT/contact_sheets"
: > "$OUT/vlm_raw.txt"
for f in *.jpg; do
  name="${f%.jpg}"
  echo "=== $name ===" >> "$OUT/vlm_raw.txt"
  z-ai vision -p "$PROMPT" -i "$f" 2>/dev/null | python3 -c "
import sys, json
raw = sys.stdin.read()
try:
    i = raw.index('{'); d = json.loads(raw[i:])
    print(d['choices'][0]['message']['content'])
except Exception:
    print('VLM-FAILED: parse error')
" >> "$OUT/vlm_raw.txt"
  echo "---" >> "$OUT/vlm_raw.txt"
  echo "done $name"
done
echo "ALL DONE"

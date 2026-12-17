# PersonaForge — COMPILED PROMPTS & SPECS
**Purpose:** everything the outgoing AI was instructed with, plus the reusable prompt assets it authored, so a successor AI inherits the exact same information. Language follows the original text. Items marked **[RECONSTRUCTED]** were rebuilt from on-disk artifacts after session context loss — faithful but not guaranteed word-for-word. Items marked **[VERBATIM]** are exact.

---

## 1. Original product concept — persona → Java cosmetics converter **[RECONSTRUCTED from `persona-studio/README.md`, `docs/RESEARCH_REPORT.md`, `docs/asset-inventory.md`]**

> Build Persona Studio: convert Minecraft **Bedrock Character Creator (persona)** cosmetics into working **Java Edition** cosmetics for five server plugins: **ItemsAdder, Oraxen, HMCCosmetics, Nexo and CraftEngine**.
>
> It must be a real asset pipeline, not a file renamer: persona ZIPs are parsed into one intermediate model, positioned on the Java player with the vanilla client's own transform constants, converted to Java item models that obey the target client's rotation rules, and written out as an installable package per plugin, with editable Blockbench projects, inventory icons, a validation report and install instructions.
>
> Deliverables: engine (parsers, IR, classification, Java model conversion, emote baking, software renderer, five exporters, validator, CLI), API server (Fastify: projects, uploads, previews, attachment overrides, queued export jobs), web studio (React + three.js: dashboard, upload, library, asset inspector, 3D editor, animation studio, icon studio, validation centre, export centre). Tests must pass; every claim must state what it rests on and what remains unproven.

Key research facts established (from `docs/RESEARCH_REPORT.md`, keep as constraints):
- Source geometry: legacy `1.8.0` format, per-face UVs, 6,961 cubes (3,716 rotated); bones carry **no pivots/rotations**; 4–8 size variants per piece, `medium` matches the Java player.
- Animated textures are vertical strips of 4–32 frames; frame count from metadata, layout detected from the sheet.
- Coordinate conversion (same as Blockbench's Bedrock importer): X negated, rotation `[-x,-y,z]`, position `[-x,y,z]`, up/down UVs rotated 180°. IR space: Y up, player faces −Z, +X = player's right, feet Y = 0.
- Placement constants read from the **decompiled vanilla client** (CustomHeadLayer / ItemTransform.apply), confirmed across 1.21.4 / 1.21.11.

## 2. Phase-1 audit & regression checkpoint (2026-11-29) **[RECONSTRUCTED from `download/regression-matrix/AUDIT_REPORT.md`]**

> Audit the entire codebase (engine 5,588 LOC, server, web, tests, docs), research the 5 target plugins and 6 reference repositories, then find the root cause — line-precise — of every user-reported bug: zero animations in exports; boots spreading over the whole body; right-side garments vanishing/distorting; wing front-invisibility; Oraxen menu pages; failing equipment tests on fresh checkout. Tag the checkpoint `audit-baseline`. Fix bugs at the root, no cosmetic-specific hacks, and re-verify every export zip by unpacking and cross-checking report.json against real content.

## 3. Full cosmetic benchmark spec — "PERSONAFORGE — Full Cosmetic Benchmark, Animation Fidelity & Conversion Engine Optimization" (2026-12-15) **[RECONSTRUCTED from `PersonaForge-qa/qa/reports/final-report.md` + harness scripts]**

> Convert **all 29 reference cosmetics** individually, install them on the isolated test server (Paper 1.21.11 + Oraxen 1.220.1), equip each on a mineflayer wearer bot, and observe each in the **actual Minecraft Java 1.21.11 client** (not a simulation): 7 standardized views per cosmetic + a gameplay recording + deterministic animation analysis + per-frame phase verification + VLM inspection.
>
> Any engine defect found must be fixed at the root — **no cosmetic-specific hacks** — and re-verified through the real client with engine tests green. Report honest statuses (PASS/PARTIAL/FAIL) with recorded evidence; document platform limits separately from converter defects. Every defect claim must survive a source cross-check (single-pass VLM verdicts are not evidence).

## 4. Spec Edition 3 — current task **[TITLE VERBATIM; P1/P2 carried faithfully from conversation; P3–P12 LOST]**

**Title:** `CRITICAL VISUAL FIDELITY REPAIR, GEOMETRY RECONSTRUCTION & ANIMATION COMPLETION`

Context: the owner personally re-checked the conversion results against the game recordings and is **not satisfied with the visual quality**; he issued a spec with 12 priorities (P1–P12) for a serious engineering & quality pass.

Known requirements:
- **P1 — Wings are invisible from the front.** Fix must be mathematically correct from the geometry / normals / thickness / pivot / transforms level. **Explicitly forbidden shortcuts:** shifting the model forward arbitrarily, flattening/squashing it, faking it with billboards. (Starting point: audit BUG D — `fillDeadFaces` <2 px + every-frame-empty + grid-column bug in `faceRegionIsEmpty`; `javaModel.ts` UV clamp collapsing out-of-frame rects to zero area.)
- **P2 — Black fallback blocks filling holes.** Establish a **7-class semantic geometry taxonomy**; keep the D-006 interior-face compositing rule but **prevent its abuse** (no solid black fallback blocks painted into holes).
- **P3–P12:** ❌ **lost in session transfer. The successor AI must ask the owner to re-paste the full spec. Do not guess.**

## 5. Persona Studio watchdog task (scheduler Job 527080) **[VERBATIM]**

```
Check that the Persona Studio site is still running: run `curl -sf http://127.0.0.1:3000/api/health`. If it responds with {"ok":true}, do nothing and reply only with 'OK: Persona Studio is up'. If it is down or the check fails, run `bash /home/z/my-project/scripts/start-studio.sh`, then verify `curl -sf http://127.0.0.1:3000/api/health` returns ok, and reply with whether the restart succeeded. Do not modify any files or data.
Task name: Persona Studio watchdog
Job ID: 527080
```
(Fires every 5 minutes. Two operational notes learned by the outgoing AI: (a) sandbox recycles can wipe `node_modules` — if `start-studio.sh` fails with `tsx: not found`, run `cd /home/z/my-project/persona-studio && npm install --no-audit --no-fund` first, then start; (b) never touch project files/data during watchdog runs.)
**STATUS: this job was DELETED on 2026-12-17 ~20:30 at the owner's explicit request** (its replies were flooding the chat). Keep the prompt text for reference; recreate the scheduled job only if the owner asks.

## 6. Standing engineering rules from the owner (apply to all work) **[VERBATIM as carried]**

1. Fix at the root, general-purpose — **no cosmetic-specific hacks**.
2. Mathematically correct geometry / transform reasoning; **no visual cheating** (no arbitrary offsets, no flattening, no fake billboards).
3. Honest PASS/PARTIAL/FAIL with recorded evidence; platform limits documented separately from defects.
4. Every fix re-verified in the **real Minecraft client**, engine tests green.
5. **Arrow Head Hat must never regress below PASS.**
6. Never auto-upload generated resource packs to any public CDN (D-001: Oraxen `upload.enabled=false`, `dispatch.send=false`).

## 7. Reusable VLM inspection prompts (authored by the outgoing AI) **[VERBATIM from scripts]**

### 7.1 Reference-profile contact-sheet prompt (`scripts/vlm_reference.sh`)
```
This contact sheet shows 16 sampled frames of a Minecraft Bedrock player wearing a cosmetic item. Analyze it and answer with this exact structure (one line each):
MOVEMENT: <do model parts physically move between frames (flap/swing/rotate) or is the model static while only texture colors/shimmer change? describe briefly>
PLAYER: <standing still / walking / other>
POSITION: <where on the body is the cosmetic (head/back/chest/arms/legs/feet) and roughly how far it extends>
VISIBILITY: <visible from which angles (front/back/sides)? does it wrap around the body?>
ANIMATION: <what exactly animates: texture color cycling, glow pulsing, movement; is it a repeating loop? estimate the visual cycle>
```

### 7.2 Seven-view comparison prompt (`PersonaForge-QA-Benchmark/pf-vlm-driver.py`, VIEWS_PROMPT)
```
You are a senior Minecraft 3D cosmetic inspector comparing the ORIGINAL Bedrock cosmetic (top row: 4 reference GIF frames from different angles) against the CONVERTED Java result (bottom row: 4 real Minecraft Java client screenshots — front, back, left, right views of the same player wearing it).

Cosmetic: {name} | Plugin: Oraxen 1.220.1 | Minecraft Java 1.21.11 (real client).

Determine and answer concisely, numbered:
1. Is the same cosmetic present in the Java screenshots (not just the player)?
2. Geometry: same overall shape/structure/proportions? Any missing or extra parts? Anything floating, buried, clipped, or mispositioned?
3. Texture: does the paint/pattern/palette match the reference on the visible parts? Any UV scrambling, stretching, checkerboard (missing texture), or wrong colors?
4. Attachment: is it worn on the right body region (head/back/chest/arms/legs/feet) at the right offset?
5. For each difference found, state: view, affected part, severity (critical/major/minor), and whether it could be a renderer difference instead of a conversion defect.
6. VERDICT line at the end: one of PASS (faithful within renderer limits), PARTIAL (works but with visible differences), FAIL (broken/missing).

Do not invent visual information. If a region is too small to judge, say UNVERIFIED.
```

### 7.3 Animation verification prompt (same file, ANIM_PROMPT)
```
You are a senior Minecraft animation and 3D cosmetic inspector.

Top row: reference GIF frames of the original Bedrock cosmetic at successive animation phases (left to right).
Bottom row: real Minecraft Java client frames captured at successive times from an actual gameplay recording (left to right, spanning two animation cycles).

Cosmetic: {name} | Plugin: Oraxen 1.220.1 | Game: Minecraft Java 1.21.11 real client.

Determine:
1. Is the cosmetic's animation actually playing in the Java frames (colors/pattern changing over time), or frozen?
2. Do the animated parts match the reference (same regions change, same kind of change — color cycling, glow, shimmer)?
3. Is the animation speed/plausible cycle consistent with the reference?
4. Does it loop cleanly (first and last Java frames show a similar state)?
5. Any frozen parts, snapping, flicker, or missing animated elements?
```
(Trailer of ANIM_PROMPT truncated in extraction — full text lives in `PersonaForge-QA-Benchmark/pf-vlm-driver.py`. Read it from disk when reusing.)

## 8. Wearer-bot control protocol (for the successor's test loop) **[VERBATIM from `scripts/pf-wearer-bot2.mjs`]**

```
Control protocol: lines appended to /tmp/pfw2/inbox.txt
  equip <persona_id>      → oraxen give + mineflayer equip into the intended slot
  unequip                 → clear all armor slots
  sneak on|off            → toggle sneaking
```
(plus `equipset` multi-item support added during the benchmark so multi-part cosmetics wear ALL their parts.)

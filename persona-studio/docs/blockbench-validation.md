# Blockbench validation of generated `.bbmodel` files

Generated projects (`<id>.bbmodel` Generic Model, `<id>.java.bbmodel` Java Block/Item) are opened in the real
official Blockbench **web build** (headless Chrome) with Blockbench's own project loader, checked against the file,
re-saved, and reopened.

- Blockbench: **5.2.2** (tag `v5.2.2`, commit `c9ace42ef1b770bdadfe656729c7833b8feb37d2`)
- Browser: Google Chrome headless via `playwright-core` (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`)

## Reproduce

```sh
git clone --depth 1 --branch v5.2.2 https://github.com/JannisX11/blockbench /tmp/bb
cd /tmp/bb && npm install && node build.js --target=web        # -> dist/bundle.js
python3 -m http.server 8931 --bind 127.0.0.1 &                   # serve the repo root (index.html)

cd <persona-studio> && npx tsx packages/engine/src/cli.ts export-all cosmetics.zip --mc 1.21.4 --out /tmp/out/pk/1.21.4 --unzip
BB_URL=http://127.0.0.1:8931/index.html DIR=/tmp/out/pk/1.21.4/itemsadder/_persona_studio \
  SHOTS=/tmp/bb/shots REPORT=/tmp/bb/report.json node scripts/bb-check.mjs
```

Options: `BB_URL`, `DIR`, `CHROME_PATH` (default `/usr/local/bin/google-chrome`), `SHARD`/`SHARDS`, `REPORT` (JSON path),
`SHOTS` (screenshot dir) + `SHOT_FILES` (comma list of basenames), `PAGE_EVERY` (files per page, default 10). Exit code is non-zero on any failure.

## What is checked

Per file, via `Codecs.project.load()`:

1. No page errors / `console.error` during load (failed-resource noise is ignored).
2. `Project` exists and `Format.id` equals `meta.model_format` (`free` / `java_block`).
3. Counts of `Cube.all`, `Group.all`, `Texture.all`, `Animation.all` and animator keyframes equal the file.
4. Textures decode (`img.naturalWidth > 0`); `width`/`height` and `uv_width`/`uv_height` equal the file.
5. First/middle/last cube (by uuid): `from`, `to`, `origin`, `rotation`, `inflate`, one textured face's `uv` and texture index; all cube uuids present.
6. No cube whose faces are all `texture: null` (Blockbench does not render those).
7. `java_block`: every `display` slot in the file (incl. `gui`, `head`) exists in `Project.display_settings` with equal translation/scale/rotation (rotation compared mod 360, Blockbench normalizes to -180..180).
8. Round trip: `Codecs.project.compile()` → close project → reload → counts/format/textures re-checked.

## Result (101 files, Blockbench 5.2.2)

| | |
|---|---|
| Files opened | 101 / 101 (53 generic, 48 java_block) |
| Round-tripped (save → reopen) | 101 / 101 |
| Cubes / groups / textures / animations / keyframes | 7973 / 1116 / 142 / 3 / 1018 |
| Java files with `head` / `gui` display slot (all matched) | 38 / 48 |
| Failed | **0** |

The first run failed three files (`avatar_state`, `ninja_poses_animation`, `sleeping_animation`): the placeholder
mannequin cubes of emote projects had `texture: null` on every face, which Blockbench reads as "face does not exist",
so the mannequin was invisible. The generator now writes `texture: false` (untextured but visible) for those cubes;
the run above is the re-run after that fix.

## Limits

- Web build, not the Electron desktop app.
- Visual check only on three sampled screenshots (`cauldron_hat`, `rgb_wings.java`, `avatar_state`); cauldron and wings render visible and textured. Other files are checked structurally, not visually.
- Cube/UV comparison samples three cubes per file; counts and uuids cover all cubes.
- Blockbench does not validate in-game appearance (Java display transforms, ItemsAdder/Nexo behaviour).

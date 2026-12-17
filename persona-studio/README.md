# Persona Studio

Converts Minecraft **Bedrock Character Creator (persona)** cosmetics into working **Java Edition** cosmetics for five
server plugins: **ItemsAdder, Oraxen, HMCCosmetics, Nexo and CraftEngine**.

It is a real asset pipeline, not a file renamer: persona ZIPs are parsed into one intermediate model, positioned on the
Java player with the vanilla client's own transform constants, converted to Java item models that obey the target
client's rotation rules, and written out as an installable package per plugin, with editable Blockbench projects,
inventory icons, a validation report and install instructions.

```
persona ZIP ─► inspection ─► geometry / texture / animation parsing ─► universal IR ─► classification + attachment
            ─► Java model (per Minecraft version) / ItemsAdder emote ─► plugin exporter ─► validation ─► install ZIP
```

## What you get

| | |
|---|---|
| **Engine** (`packages/engine`) | Parsers, IR, classification, Java model conversion, emote baking, software renderer, five exporters, validator, CLI |
| **API server** (`apps/server`) | Fastify: projects, uploads, previews, attachment overrides, queued export jobs |
| **Web studio** (`apps/web`) | React + three.js: dashboard, upload, library, asset inspector, 3D editor, animation studio, icon studio, validation centre, export centre |

## Quick start

Requires Node 22+ (developed on Node 24).

```bash
npm install
npm run build          # type-checks the engine and builds the web app
npm start              # API + web studio on http://localhost:8787
```

Development: `npm run dev:server` (API on 8787) and `npm run dev:web` (Vite on 5173, proxies `/api`).
Environment: `PORT`, `HOST`, `DATA_DIR` (default `apps/server/data`), `WEB_DIST`, `LOG_LEVEL`.

### CLI

```bash
npm run convert -- inspect  bundle.zip
npm run convert -- export   bundle.zip --plugin itemsadder --mc 1.21.4 --out out
npm run convert -- export-all bundle.zip --mc 1.21.11 --out out --unzip
```

`bundle.zip` is either one persona ZIP or a ZIP of persona ZIPs. Every inner ZIP becomes exactly one cosmetic.

### Tests

```bash
npm test               # 33 tests
npm run typecheck
```

Tests that need the real 53-persona bundle look for it at `PERSONA_BUNDLE`, `packages/engine/test/fixtures/cosmetics.zip`
or the workspace attachments, and are skipped when it is absent (the bundle is third-party content and is not in the
repository). The synthetic-fixture tests always run.

Browser end-to-end run against a started server:

```bash
BASE=http://127.0.0.1:8787 BUNDLE=/path/to/cosmetics.zip CHROME_PATH=/path/to/chrome node scripts/web-e2e.mjs
```

## How each kind of piece is exported

| Persona piece | Java result |
|---|---|
| Hats, helmets, crowns, horns, masks, headphones | 3D item model worn in the **head slot** (native in all five plugins) |
| Wings, backpacks, back accessories | 3D item model on an **armor stand riding the player**: Oraxen `backpack_cosmetic` natively, HMCCosmetics `BACKPACK`; for ItemsAdder / Nexo / CraftEngine an HMCCosmetics companion config is generated. Pieces authored at waist height are lifted onto the upper back by default (Java wing convention) and pushed clear of the torso so they show from the front too; edit the attachment in the studio to fine-tune |
| Full-body pieces with a head part | The head part is worn; the complete piece is also exported as a display item, and the report says which parts are not worn |
| Shirts, trousers, boots, arm pieces | Display item only. Java draws 3D item models on the head slot only; limbs cannot carry models without a custom player model |
| Inventory icon | A rendered picture of the model (transparent PNG) shown in inventories; the 3D model is kept for worn / held / dropped. Can be turned off per export |
| Emotes | ItemsAdder `.player_animations` emote (20 fps baked keyframes). The other four plugins have no player animation system, and the report says so |
| Texture-only face layers | A head shell is **reconstructed** from the layer and tagged as reconstructed everywhere |
| Texture-only body layers | Kept in the project, reported as not exportable (a plugin cannot repaint player skins) |

## Plugin support

| Plugin | Checked against | Evidence |
|---|---|---|
| ItemsAdder 4.0.18 | The supplied JAR (classes + bundled player animations) | JAR verified |
| Nexo 1.8 / 1.30 | The supplied 1.8 JAR (decompiled); 1.30 documentation | JAR verified (1.8) |
| Oraxen 1.220.1 | Public source, commit `083a6db` | Source verified |
| HMCCosmetics 2.9.3 / 2.9.2 | Public source `remapped` `4bfdc52` + HibiscusCommons 0.9.4 | Source verified |
| CraftEngine 26.9.2 | Public source `b3079c5` | Source verified |

Minimum Minecraft version for every export: **1.21.4**. Model rotations follow the client version you pick:
22.5° single-axis steps (1.21.4–1.21.5), free single-axis angles (1.21.6–1.21.10), multi-axis (1.21.11+, 26.x).

See [`docs/RESEARCH_REPORT.md`](docs/RESEARCH_REPORT.md) for the placement maths, per-plugin findings and limits,
[`docs/research/`](docs/research) for the raw research notes and
[`docs/blockbench-validation.md`](docs/blockbench-validation.md) for the Blockbench check.

## Honest limits

- The packages were loaded on live Paper servers (ItemsAdder, CraftEngine, Nexo, HMCCosmetics; see
  `tools/ingame-test/`), but no real client has rendered them: join once with a real client and look.
- Oraxen was not run (licence); its export is checked against its source only.
- Back pieces sit slightly off while sneaking and do not lean with the body (the armor stand cannot).
- Texture animation speed is not stored in persona files; the default is 2 ticks per frame and is an export option.
- Only the `medium` body-size variant (and its slim-arm variant for previews) is exported; the other variants stay in
  the project and in the `.bbmodel`.

# PersonaForge Audit Report (PHASE 1)

Date: 2026-11-29. Baseline checkpoint: git tag `audit-baseline` (commit `337a5bd`).
Scope: full read of `packages/engine/src` (5,588 LOC), `apps/server`, `apps/web`, tests, docs, debug scripts, plus research into 5 target plugins and 6 reference repositories (see `docs/research/six-repos-study.md` and `docs/research/profiles/*.md`).

## 1. Architecture inventory (what exists)

| Layer | Location | State |
|---|---|---|
| Source parsers | `packages/engine/src/source/` (bedrockGeometry, bedrockAnimation, inspect, javaPack, textures, png) | Working; several drop-risks (below) |
| IR | `src/ir/types.ts` | Sound conventions: Blockbench px, Y-up, +X = player right, feet Y=0 |
| Classification | `src/analysis/classify.ts` | Geometry-share + metadata reconciliation; feet selection too narrow |
| Converters | `src/convert/` (pipeline, javaModel, equipment, bbmodel) | Core of most user-visible bugs |
| Animation | `src/animation/` (synth, rig, molang, iaPlayerAnimations, itemsadderEmote) | Reachable only by bbmodel/preview/emotes |
| Exporters | `src/exporters/` (itemsadder, oraxenNexo, hmccCraftEngine) | 5 plugins covered; **no wearable animation artifacts** |
| Validation | `src/validate/exportValidator.ts` | Structural only; misses animation-presence, facing, menu-merge |
| Render | `src/render/` (icon, rasterizer, mannequin) | Software renderer + three.js preview; back-face culling only |
| Server | `apps/server` (Fastify, :3000) | Full project/upload/export/icon/pose API; no GIF endpoints |
| Web | `apps/web` (React+three.js) | Library/Inspector/Editor/Animation/Validation/Export pages |
| Tests | `packages/engine/test` | 31 executed / 42 with fixtures; equipment tests **fail on fresh checkout** (`/tmp/ref` missing, no skip guard) |
| Docs | `docs/` | RESEARCH_REPORT (honest not-proven list), asset-inventory, blockbench-validation, research/* |

## 2. Confirmed root causes of the user-reported bugs (line-precise)

### BUG A — Wings/cosmetics: ZERO animations in exports; everything static (top priority)
1. `ConvertedCosmetic` (pipeline.ts) has **no animation field** except `emote`; `convertCosmetic()` reads `cos.animations` **only for `category === 'emote'`** (L166–175). The synthesized `ambient_flap` (synth.ts, attached at inspect.ts L384–391) is therefore **dropped for every wearable**.
2. All five exporters write **no animation artifact** for wearables. Only carriers in exported zips: texture `.png.mcmeta` flipbook (when frameCount>1) and ItemsAdder `.player_animations` (emotes only).
3. Frame-count detection (textures.ts L63–68) without metadata recognizes only `H % W === 0` vertical strips → non-conforming sheets collapse to 1 frame → **no mcmeta → fully static**.
4. `packTexture` (pipeline.ts L143–156) writes mcmeta only when `frameCount > 1`; validator never checks “multi-frame texture ⇒ mcmeta present”.
5. Research verdict (profiles): **no target plugin supports bone animation for worn items**; texture flipbook is the only in-game animation medium → the flipbook path must be guaranteed, and full animation JSONs must ship as first-class artifacts.

### BUG B — Boots spread over the whole body
1. `equipmentSlotFor` (equipment.ts L340–356) can select `feet` **only** via metadata `persona_feet` or classification `feet`; classification requires legs-group dominance AND `maxY ≤ 7` (classify.ts L81) → knee-high boots become `legs` (full leggings) or `chest` (mixed-cube count rule L346).
2. Legs slot paints the torso region of the leggings sheet (`slotLimbs['legs']` includes `'body'`, L383–388) — correct for real pants, wrong for boots.
3. Texture-only reconstruction offers **all** zones `['body','arms','legs']` (inspect.ts L359–360) regardless of piece type → feet pieces get torso/arm shells.
4. `convertCosmeticParts` defaults unmatched bones to zone `'top'` (pipeline.ts L292) → phantom chest items wearing boot art.

### BUG C — Right-side garments vanish/distort; hand tattoo misaligned (shared cause)
`LIMB_IR` (equipment.ts L252–259) places the player’s **right** limbs at **−X**, contradicting the IR convention (types.ts: +X = player right; bedrockGeometry.ts, mannequin.ts agree on +X). Consequences in `paintCube` (L277–334): right-limb cubes are disjoint from their boxes → **skipped** (L307) or squeezed into a 1-px strip (L309–310); the position fallback (L439–451) also swaps left/right (`cx<0 → armRight/legRight`) and mirror-flips only `left` limbs (L331) → art lands mirrored or missing. This single sign error is the highest-leverage fix (bugs B, C, D all inherit it).

### BUG D — Wings invisible from the front
1. `fillDeadFaces` (pipeline.ts L103–131) only auto-duplicates opposite faces on **planes thinner than 2 px** (L117), requires the opposite face’s region to be empty on **every** frame (L123–127), and `faceRegionIsEmpty` (L71–90) **ignores grid-column offsets** (`fy = f*frameHeight` only) → wrong region checked on grid sheets → fill skipped. Wing front faces stay dead → invisible from front, visible from back.
2. Java UV export clamps out-of-frame rects to the frame edge (javaModel.ts L296–300): a fully-outside rect collapses to zero area → invisible face instead of Bedrock edge-clamp.

### BUG E — Oraxen menu pages
`exportOraxen` already merges one job into one `<ns>_cosmetics.yml` (one file = one page in Oraxen’s browser). Risk remains for multi-job exports and different namespaces; validator has no single-file rule. Oraxen sub-GUIs cap at 45 items/page (source-verified) — 29 cosmetics fit on one page.

### BUG F — Test infrastructure
`equipment.test.ts` reads `/tmp/ref/cosmetics/*.zip` with **no skip guard** → hard FAIL on fresh checkouts. No regression tests exist for: animation artifacts in exports, wing front-visibility, geometry-slot fidelity on real assets.

## 3. Animation media per target plugin (research-verified)

| Plugin | Worn texture anim | Worn bone anim | Emote/player anim | Armor layers |
|---|---|---|---|---|
| ItemsAdder 4.0.18 | YES (mcmeta) | NO | `.player_animations` (modern 1.21.4+) | equipments/equipment assets |
| Oraxen 1.220.1 | YES (item models) | NO | NO | equippable.slot + CustomArmor component |
| CraftEngine 26.11 | YES (item models) | NO | NO | equipments → equipment json; **official Geyser extension** |
| Nexo 1.30.2 (JAR supplied: 1.19.1) | YES (item models) | NO | NO (glyphs only) | CustomArmor layer1/layer2 + asset_id |
| HMCCosmetics 2.9.2 | passthrough | NO (ModelEngine balloons only) | removed | fake-equipment packets, BACKPACK=marker stand |

Conclusion: **flipbook (mcmeta) is the sole in-game motion medium for wearables** across all 5; bone animation ships as artifacts (animation.json + bbmodel) for ModelEngine-style rigs and future use; emotes remain ItemsAdder-only.

## 4. Required improvements (fix plan)

1. **Animation pipeline (P0):** carry `animations` in `ConvertedCosmetic`; export per-cosmetic `animation.json` (Blockbench-sign Bedrock format) + guarantee flipbook (robust frame detection: vertical/horizontal/grid, non-multiple heights; always write mcmeta when frames>1); extend ambient synthesis beyond `category==='back'`; emote loop fixes; validator rule “frames>1 ⇒ mcmeta”.
2. **Equipment fidelity (P0):** fix `LIMB_IR` sign convention + fallback side-assignment + flipX logic; geometry-derived `feet` evidence in `equipmentSlotFor`; restrict texture-only reconstruction zones by piece type; conservative default zone in `convertCosmeticParts`.
3. **Wing facing (P0):** rewrite `fillDeadFaces` (per-frame emptiness with grid offsets, thickness-agnostic fill when a face is fully dead); fix UV-clamp collapse; add front-view render assertion.
4. **Menu (P1):** validator rule = exactly one items yml per export for Oraxen/Nexo; default export = all cosmetics.
5. **Generalization (P1):** remove/flag cosmetic-specific hacks (body-size assumption, dead SKIN_BOXES); route unknown animation files into parsing with loud diagnostics; keep rules modular.
6. **Tests (P0):** skip-guard equipment tests; new regression tests for all of the above; re-run suite.
7. **Website (P2):** GIF reference pairing + display, diagnostics page, regression dashboard (Phase 12).
8. **In-game testing:** sandbox has **no Minecraft client/GUI** — cannot execute Phase 6 real-client tests. Existing tooling: mineflayer packet checks (`tools/ingame-test/`), Blockbench headless validation. This limitation is reported explicitly and honestly; matrix entries stay `UNTESTED` unless verified by other means.

## 5. Working functionality to preserve
- Placement transform chain (verified ≤0.002 px vs independent vanilla copy on 4 MC versions) — do not touch the math; only the flagged sign bugs.
- 5-plugin export structure + validator framework; e2e web tests; icon rendering; IR round-trip.

# Persona Studio — research report

What the converter does, what each claim rests on, and what is still unproven.

## 1. Source assets (Bedrock Character Creator pieces)

Measured on the supplied bundle of 53 persona ZIPs (see `asset-inventory.md` for the per-ZIP table):

- 45 ZIPs have geometry and textures, 5 have textures only, 3 have animation only.
- Geometry is legacy format `1.8.0` (`"geometry.<name>"` keys), per-face UVs, 6,961 cubes, 3,716 of them rotated.
  The parser also reads the 1.12+ `minecraft:geometry` layout and box UVs.
- Bones carry no pivots or rotations; they hang off persona skeleton bones (`head`, `body`, `leftArm`, …) by name.
- Each piece ships 4–8 variants (`tall`, `medium`, `small`, `smaller` × `wide`/`slim` arms). `medium` matches the Java
  player (head 24..32 px) and is the exported variant; all variants are kept in the project and the `.bbmodel`.
- Animated textures are vertical strips of 4–32 frames; the frame count comes from metadata and the layout
  (vertical / horizontal / grid) is detected from the sheet, not assumed.
- `texture_sources` are skin layers. `use_face_uv` sheets are 32×32 per frame: rows 0–15 the head box, rows 16–31 the
  overlay box. Body layers are 128×128 skin layers.
- Emote animations use `pre`/`post` keyframes and Molang (`5+math.sin(q.anim_time*360)*1`), evaluated per sample.

Coordinate conversion (same as Blockbench's Bedrock importer): X is negated (`from.x = -(origin.x + size.x)`),
rotation becomes `[-x, -y, z]`, position `[-x, y, z]`, and `up`/`down` face UVs are stored rotated by 180°.
IR space is Blockbench space: Y up, player faces −Z, the player's right is +X, feet at Y = 0.

## 2. Placement on the Java player

Read from the decompiled vanilla client (26.3, unobfuscated; the same constants were confirmed in 1.21.4 through
Mojang's mappings). "px" are player-model pixels, i.e. before the player's 0.9375 render scale.

**Item in the player's head slot** (`CustomHeadLayer`, `ItemTransform.apply`):

```
v      = Rxyz(display.rotation) · (display.scale ∘ (p − 8)) + display.translation      (model units)
player = (0, 28, 0) + 0.625 · v                                                          (px; neck pivot at 24)
```

Model north (−Z) is the player's front, +X the player's right; there is no mirroring. Translation is **not**
multiplied by the scale. `display.rotation` is `rotationXYZ` (Rx·Ry·Rz); element rotation is `rotationZYX`
(Rz·Ry·Rx), which is Blockbench's Euler order. The head item is only drawn when the item has no equipment asset:
that is why every head export sets `equippable` with a slot and no model/asset id.

**Item on the head of an armor stand riding the player** (how HMCCosmetics and Oraxen show back pieces):

```
stand feet        = player passenger attachment = 1.8 blocks (1.5 while sneaking)
stand head pivot  = 1.501 − 1/16 blocks above its feet; the stand is not scaled by 0.9375
pivot in player px = (1.8 + 1.4385) · 16 / 0.9375 − 0.016 = 55.254      (ARMOR_STAND_BACK_NECK_Y)
px per model unit  = 0.625 / 0.9375 = 0.6667
```

HMCCosmetics spawns an invisible **marker** stand, Oraxen an invisible non-marker stand; both mount it on the player
and put the item in its head slot, so the same numbers apply (Oraxen's `small: true` would change them and is not
used). Oraxen parses `offset`/`scale` for its mechanic but never applies them, so they are not written.

Consequences that come from the client, not from the files: while sneaking the stand drops 0.3 block but the body
drops differently and leans, so back pieces sit a little off; HMCCosmetics feeds the stand the player's look yaw.

**How it is checked.** `test/placement.test.ts` pushes every exported element through an independent copy of that
chain and compares the corners with the source cubes: all 38 wearables of the bundle (26 head, 12 back) land within
0.002 px for 1.21.4, 1.21.6, 1.21.11 and 26.3. A second test re-renders every exported model and compares it with a
render of the source, which also catches UV orientation mistakes (a deliberate 90° UV error fails it).

## 3. Java item model rules by client version

| Client | Element rotation | Converter |
|---|---|---|
| 1.21.4 – 1.21.5 | one axis, −45…45 in 22.5° steps | cube re-expressed as (one of the 24 cube orientations) × (allowed single-axis angle); faces and UV rotations are remapped |
| 1.21.6 – 1.21.10 | one axis, any angle in −45…45 | same decomposition with a free angle |
| 1.21.11+, 26.x | `x`/`y`/`z` together | rotation copied through |

All 3,716 rotated cubes of the bundle's exported variants are exact under the strictest rule (0 approximations).
When a rotation cannot be exact, the nearest allowed rotation is used, the box is re-centred on its true position so
only the orientation carries the error, and the error in px is reported.

Other rules enforced: element coordinates within −16…32 (the client refuses the model otherwise; large models are
shrunk and scaled back up through `display`), `display` translation within ±80 and scale within 4, UVs in 0…16,
`.png.mcmeta` for animated sheets (re-stacked vertically when the source layout is not a vertical strip).

## 4. Plugins

| | ItemsAdder | Oraxen | HMCCosmetics | Nexo | CraftEngine |
|---|---|---|---|---|---|
| Checked version | 4.0.18 | 1.220.1 | 2.9.3 (+ HibiscusCommons 0.9.4) | 1.8 (JAR), 1.30 (docs) | 26.9.2 |
| Evidence | supplied JAR | source `083a6db` | source `4bfdc52` | supplied JAR | source `b3079c5` |
| Head 3D item | `behaviours.hat: true` | `components.equippable.slot: HEAD` | `slot: HELMET` | `Components.equippable.slot: HEAD` | `data.equippable.slot: head` |
| Back attachment | no → HMCC companion | `mechanics.backpack_cosmetic` | `slot: BACKPACK` | no → HMCC companion | no → HMCC companion |
| Emotes | `.player_animations` | no | removed from the plugin | no | no |
| Model binding | `resource.model_path` | `pack.model` (shortcut folders → `assets/minecraft`) | `model-id` (item_model) + own resource pack | `Pack.model: ns:path` | `model.path` |

Per-plugin notes:

- **ItemsAdder.** The runtime reads `.player_animations` (one keyframe set per 0.05 s, global bone transforms), not
  `.iaentitymodel`; the file is normally written by the ItemsAdder Blockbench plugin. The baker reproduces that
  plugin's maths; re-baking the plugin's own example project reproduces all 16 animations bundled in the JAR
  (positions exact, rotations within one rounding step). Persona `hip` + `body` are folded into ItemsAdder's single
  `pbody_2` bone by posing in world space first.
- **Nexo.** The supplied JAR is 1.8 (NMS up to 1.21.4). In 1.8 the sections are capitalised `Pack` / `Components`,
  the equipment key under `equippable` is `model` (current docs call it `asset_id`), nothing generates an item
  definition for a hand-written `Components.item_model`, and there is no `prefer_item_models` setting. The export
  therefore sets only `Pack.model` and lets Nexo assign CustomModelData / item_model itself, which is valid for 1.8
  and for the documented 1.30 format. Nexo's pack validator rejects textures above 512 px unless they have an
  `.mcmeta`; animated sheets always ship one. Nexo's `backpack` mechanic is a storage GUI, not a cosmetic.
- **Oraxen.** `pack/models` and `pack/textures` map to `assets/minecraft`, so model and texture references carry no
  namespace. The backpack mechanic triggers from the chestplate slot through the inventory.
- **HMCCosmetics.** Cosmetic permissions are registered OP-only by default; the install notes give the grant.
  `height` is only read together with `firstperson-item`, so neither is written. Names use `<!i>` because 1.21.4+
  renders custom names in italics. Item references for the companion configs: `itemsadder:<ns>:<id>`, `nexo:<id>`,
  `craftengine:<ns>:<id>` (HibiscusCommons hooks).
- **CraftEngine.** Display names are a `data` processor (`data.item-name`); a top-level `item-name` is ignored.

Latest versions on 2026-11-10: ItemsAdder 4.0.18, Oraxen 1.220.1, HMCCosmetics 2.9.2 released (2.9.3 on the branch),
Nexo 1.30, CraftEngine 26.9.2.

## 4b. Inventory icons

By default every item ships a rendered picture of its model (`_icon.png`, 64×64, transparent background, drawn by
the engine's own renderer from the same geometry and textures) and shows it in inventories, while the 3D model is
still used when the item is worn, held or dropped. The switch is the 1.21.4+ item definition
`minecraft:select` on `minecraft:display_context` (`gui` → flat `item/generated` model with the picture, fallback →
the 3D model). How each plugin gets there:

| Plugin | Binding | Checked |
|---|---|---|
| ItemsAdder | `graphics: {icon: <texture>, model: <model>}`; ItemsAdder builds the select itself | live: generated definition printed from its pack |
| CraftEngine | `model: {type: minecraft:select, property: minecraft:display_context, cases, fallback}` | live: generated definition printed from its pack |
| Nexo | own `assets/<ns>/items/<id>.json` + `Components.item_model: <ns>:<id>` | live on 1.8: all 48 definitions resolve after Nexo's obfuscation |
| Oraxen | `pack.gui_model` (Oraxen wraps the definition in the select) | source only |
| HMCCosmetics | own item definition in the shipped resource pack | file content only |

Turn it off per export ("3D-rendered picture as inventory icon" in the Export Center, `--model-icon` in the CLI) to
show the 3D model itself as the icon. No real client has rendered these icons.

## 5. Blockbench

There is no official Blockbench CLI. The studio writes Blockbench 5.0 project files directly (`meta.format_version
"5.0"`, groups in `groups[]`, tree in `outliner[]`, textures embedded): `<id>.bbmodel` (Generic Model, the piece in
player space with the persona skeleton as groups and every variant as a folder; emotes get the player rig and the
animation) and `<id>.java.bbmodel` (Java Block/Item project of the exported model with its display settings).
`docs/blockbench-validation.md` records the check against the real Blockbench web build.

## 6. Live server test

Run on private local servers with two scripted (mineflayer) players; steps and scripts are in `tools/ingame-test/`.

| Server | Plugins | Result |
|---|---|---|
| Paper 1.21.11, Java 25 | ItemsAdder 4.0.18 (+ ProtocolLib dev), CraftEngine 26.9.2, HMCCosmetics 2.9.3 + HibiscusCommons 0.9.4 | ItemsAdder loaded all 48 items and 3 emotes and built its pack with our 48 models; CraftEngine loaded 48 items and validated its pack with no warnings; HMCCosmetics loaded the 12 companion back cosmetics and the menu |
| Paper 1.21.4, Java 21 | Nexo 1.8, HMCCosmetics 2.9.3 | Nexo loaded 48 items and regenerated its pack with no warning about our files (CustomModelData assigned by Nexo); HMCCosmetics companion loaded |
| Paper 1.21.11 (separate boot) | HMCCosmetics standalone package | 38 cosmetics and the menu loaded with no errors |

Checked with the two players: a head item from each of ItemsAdder, CraftEngine and Nexo goes into the helmet slot
and the other player receives it with the expected model binding (`equippable: {slot: head}` with no asset id on
CraftEngine and Nexo); `/cosmetic apply persona_rgb_wings` makes the other player receive an armor stand mounted on
the wearer with the item in its head slot, for items coming from ItemsAdder, CraftEngine, Nexo and the standalone
package. No warning or error in any log was caused by the generated files.

## 7. What is not proven

- No real Minecraft client has rendered these exports: the scripted players read packets but draw nothing. Placement
  rests on the client code and the tests in section 2.
- The three ItemsAdder emotes are registered (unknown names are rejected, these are accepted); that they play
  correctly was not observed.
- Only `cauldron_hat` and `rgb_wings` were exercised by the scripted players; all items were loaded by the plugins.
- Oraxen was not run (it needs a purchased licence); its configs are checked against its source only.
- Nexo 1.30 was checked against documentation only; the live run used the supplied 1.8 JAR on 1.21.4.
- First-person backpack variants (HMCCosmetics `firstperson-item`) are not generated.
- Body skin layers (shirts, trousers painted onto the skin) cannot be exported as wearables by any of the plugins.

# ItemsAdder emotes/items, Blockbench project format, Java item model limits

Research date 2026-11-08. Target: Minecraft 1.21.4+, ItemsAdder 4.0.18.
"VERIFIED" = checked by reading source or running code in this sandbox. "DOC" = from a cited page.

The wiki.itemsadder.com pages return HTTP 403 (Cloudflare) to fetchers. Their source is public markdown:
https://github.com/LoneDev6/Wiki-ItemsAdder (raw: https://raw.githubusercontent.com/LoneDev6/Wiki-ItemsAdder/master/<path>.md).
All wiki citations below use that raw source.

---------------------------------------------------------------------------
## A. ItemsAdder player emotes

Sources:
- Wiki: adding-content/player-emotes/README.md, animations.md, advanced-properties.md, faq/emotes-issues.md (all in Wiki-ItemsAdder).
- Blockbench plugin source: https://github.com/ItemsAdder/itemsadder-entity (also reachable as LoneDev6/itemsadder-entity). Branch `main`, public, archived/read-only, last push 2026-09-29. Forked from Animated-Java, Apache-2.0. Releases: https://github.com/ItemsAdder/itemsadder-entity/releases (latest 1.3.5, 2026-08-19, one asset `iaentitymodel.js`). README says a newer, recoded plugin lives at https://github.com/ItemsAdder/itemsadder-blockbench-releases. I could not list that repo (API returned Not Found).
- The ItemsAdder 4.0.18 jar (attached) contains the built-in player rig and default config (VERIFIED, below).

### A1. Workflow (DOC + VERIFIED against plugin source)
1. Install Blockbench >= 4.7.4, desktop app (the wiki says "don't use the web app").
2. File -> Plugins -> "load plugin from file" -> `iaentitymodel.js` (from the releases page above). There is no official template download. The plugin bundles two templates, `src/assets/player_emote_blank.json` and `player_emote_examples.json`. File -> New -> **"ItemsAdder Entity Model"** asks "blank" or "with examples", then the emote pack name.
3. ItemsAdder `config.yml` must have these (the wiki shows the key as `custom-entitites` with the typo; the shipped 4.0.18 config.yml uses `custom_entities`):
```yaml
entities:
  custom_entities:
    enabled: true
    emotes:
      enabled: true
      third_person_view: false     # global default, see A5
emotes:
  1_21_4_plus_modern_method: true    # 1.21.4+ method (default true in 4.0.18)
  legacy_shaders: false
  1_21_5_to_1_21_9_shaders: false
```
4. Save the project as `<anything>.iaentitymodel` under `plugins/ItemsAdder/contents/<namespace>/` (wiki: `ItemsAdder/contents/my_emotes/`).
   - `validateItemsAdderContentsFolder` in `src/exporters/itemsadderYaml.ts` accepts any path matching `plugins/ItemsAdder/contents/<ns>/...`, `ItemsAdder/contents/<ns>/...` or `contents/<ns>/...`.
   - The first folder after `contents/` must equal the project's `meta.settings.iaentitymodel.namespace`, or export fails with "Wrong namespace".
5. Press the "ItemsAdder" menu -> **Export**. The PLUGIN does the export, not ItemsAdder:
   - `src/exporters/animationExporter.ts` calls `createAnimationFile` (`animationFileBuilder.ts`), writes the file (`animationFileWriter.ts`), then calls `syncEmoteYaml` (`itemsadderYaml.ts`).
   - Output file is a hidden file named exactly `.player_animations`, or `.player_advanced_animations` when the project adds custom models (`addsAdditionalModels: true`). It is written to `<project dir>/[resourcepack/assets/<ns>/]models/entity/<projectName>/`. Folder resolution is `getResourceRootFolder` in `src/util/utilz.ts`: if `<projectdir>/resourcepack/assets` exists use `resourcepack/assets/<ns>`, else `resourcepack/<ns>`, else `<projectdir>/assets/<ns>`, else `<projectdir>/<ns>`, else the project dir itself. For the plain layout that is `contents/<ns>/models/entity/<projectName>/.player_animations`.
   - Custom models (JSON, `addsAdditionalModels`) are written next to it as `<bone>.json`, with scale and variant models. Their textures go to `.../textures/entity/<projectName>/`.
   - It also writes/updates `custom_emote_<projectName>.yml` in the project folder (see A4).
6. Reload: no custom models -> `/iareload`; custom models/textures -> `/iazip`.
7. The 4.0.18 jar contains ItemsAdder's own default rig as `internal/player/{phead_0,pbody_2,parm_left_3,parm_right_4,pleg_left_1,pleg_right_5,sus_6}.json` plus `internal/player/player.player_animations` (16 animations: idle, walk, ... show_item). Because the plugin writes the animation file itself, `.player_animations` is a plain JSON file we can generate without Blockbench (A6).

### A2. Is `.iaentitymodel` a `.bbmodel` with extra fields? Yes (VERIFIED)
Plugin `src/modelFormat.js`: `new Codec('iaentitymodel', {extension:'iaentitymodel', load_filter:{extensions:['iaentitymodel'], type:'json'}, id:'ia/iaentitymodel', name:'ItemsAdder Entity Model', ...})`. `compile()` builds a normal Blockbench project JSON.
Observed in `example_advanced_emotes.iaentitymodel` (https://raw.githubusercontent.com/LoneDev6/SpigotUtilities/master/ItemsAdder/various_files/example_advanced_emotes.iaentitymodel) and in the bundled `player_emote_blank.json`:
```
top-level keys: meta, name, model_identifier, visible_box, variable_placeholders, variable_placeholder_buttons,
                timeline_setups, unhandled_root_fields, resolution, elements, outliner (nested groups; NO "groups" array), textures, animations
meta: { "format_version": "0.0" | "1.0", "creation_time": <epoch>, "model_format": "ia/iaentitymodel", "box_uv": false,
        "settings": { "iaentitymodel": { "namespace":"custom", "projectName":"example_advanced_emotes",
                      "addsAdditionalModels": true, "modelScalingMode":"7x7x7"|"3x3x3", "rotationMode":"precise"|"smooth" } },
        "variants": {"default": {}}, "uuid": "..." }
```
- `meta.format_version`: plugin `FORMATV='1.0'`. `migrateLegacyAnimationRotations` converts "0.0" files by negating x and z of every rotation keyframe's data_points. Bundled templates and the sample are still "0.0" and get migrated on load. Our generator should write "1.0" with already-negated values, or write "0.0" and rely on migration.
- Groups are stored nested inside `outliner[]` as full objects: {name, uuid, origin, color, boneType, export, mirror_uv, isOpen, locked, visibility, autouv, children:[...]}. Cubes are in `elements[]` with `faces{north,east,south,west,up,down:{uv,texture}}`, `from`, `to`, `origin`, `rotation`, `box_uv:false`, `type:"cube"`, `uuid`.
- Group `boneType` values used by the plugin include "head" (see `headBoneChildren.ts`) and "hatPivot"/hand pivots (see the `.player_animations` bones list, A6).
- Animation object (Blockbench-standard plus ItemsAdder props `animType`, `canPlayerMove`):
  `{uuid, name, loop:"loop"|"once", override, length, snapping:20, anim_time_update:"", blend_weight:"", start_delay:"", loop_delay:"", animType:"idle"|"walk"|"attack"|"death"|"fly"|"other"|null, canPlayerMove:<string/bool>, animators:{ <bone-group-uuid>:{name:<bone name>, type:"bone", keyframes:[{channel:"rotation"|"position"|"scale", data_points:[{x:"-2",y:0,z:"2"}], uuid, time, color:-1, interpolation:"catmullrom"}]} }}`.
  Sound/particle effects are Blockbench `effects` animators. Loop start/end markers are keyframes read through `src/constants/loopMarkers.ts` (loop mode `loop` with start/end markers gives the start->loop->end behaviour).
- Export constraints (animationFileBuilder.ts): at least 1 non-static animation; every animation must be longer than 1 frame (zero length is an error); the plugin removes its internal "static" animation (stored in `store.staticAnimationUuid`) before export. Position Y gets `PLAYER_EMOTE_HEAD_Y_OFFSET` added.

### A3. Required built-in bones (CORRECTION to the assumed names)
`src/constants/internalPlayer.ts` ("Compatibility contract with the ItemsAdder Java loader. Do not rename these casually."):
```ts
INTERNAL_PLAYER_BONE_NAMES = ['parm_left_3','parm_right_4','pbody_2','phead_0','pleg_left_1','pleg_right_5','sus_6']
REQUIRED = all except 'sus_6'
hasInternalPlayerSkeleton(groups) = every REQUIRED name is a group name     // this is how a project is detected as a player-emote project
INTERNAL_PLAYER_SUS_BONE_UUID = '77440795-2e48-1bbd-3fee-ed8401fb4688'; BUILTIN_PLAYER_TEXTURE_UUID = 'e10a3209-9ffd-9d01-d2d9-0dd09446ec62'
```
Bone names carry a numeric suffix: `phead_0`, `pleg_left_1`, `pbody_2`, `parm_left_3`, `parm_right_4`, `pleg_right_5`, `sus_6`. Plain `phead` or `pbody` do NOT match.

Hierarchy and pivots in `player_emote_blank.json` (Blockbench px, Y up):
```
main (origin 0,0,0)
  pbody_2   origin [0,12,0]
    phead_0       [0,24,0]   children: cube(-4,24,-4 -> 4,32,4), hat_slot [1,13,-0.3]
    parm_left_3   [-5.15,22,0]  + left_arm_slot  [-5.15,12,0]
    parm_right_4  [5.25,22,0]   + right_arm_slot [5.75,12,0]
    (body cube)
  pleg_left_1   [-1.8,12,0]
  pleg_right_5  [1.9,12,0]
  sus_6         [0,16,0]
```
`hat_slot`, `left_arm_slot`, `right_arm_slot` are item-slot groups (they appear in the jar's `.player_animations` as boneType hatPivot etc.). Cubes use the standard 64x64 skin layout on texture uuid `e10a3209-9ffd-9d01-d2d9-0dd09446ec62`, `texture` index 0.

What must not be changed (wiki animations.md, "Important"):
- DO NOT delete any built-in player bone (plugin enforces it: `internalBoneProtection.ts` proxies `OutlinerNode.remove`).
- DO NOT resize any built-in bone. It "simply won't work ingame".
- Edit built-in bones only in the animation view (rotate/move).
- Hide a built-in bone by animating scale to 0,0,0 (set 1,1,1 to show again). To hide a custom element in one animation, put a scale 0 keyframe at the first frame.
- You may import any `.bbmodel` into the scene; a custom model makes the file `.player_advanced_animations`.

### A4. Emote YAML (DOC advanced-properties.md; keys VERIFIED as strings in the jar classes)
Generated automatically by Export as `custom_emote_<projectName>.yml`: `info.namespace` plus `emotes.<animation name>: {id: <animation name>, can_player_move: <bool>}`. Extra properties come from a hand-written yml in the same namespace (see the `syncEmoteYaml` merge logic: existing `emotes.<name>` keys are preserved).
```yaml
info:
  namespace: test_emotes
emotes:
  example_1:
    id: example_1
    enabled: false
    hide_equipment: {helmet: true, mainhand: true, offhand: true}
    can_player_move: false
  example_2:
    id: example_2
    cancel_conditions: {sneak: false, take_damage: false, deal_damage: false, in_air: false}
    hide_equipment: {helmet: false, mainhand: false, offhand: false}
    can_player_move: true
    third_person_view: true        # added 4.0.16, issue #5074; can_player_move is ignored while true
    on_stop: {stop_sounds: true, skip_emote_end: true}
    background_music:
      sound: {name: test_emotes:my_song}     # also category/volume/pitch (strings in jar)
      repeat_interval_seconds: 5
```
`third_person_view` source: https://github.com/PluginBugs/Issues-ItemsAdder/issues/5074 (milestone 4.0.16).

### A5. Playing / permissions (DOC animations.md; plugin.yml VERIFIED in jar)
- `/iaemote <emote|stop|stop-now> [player]` (alias `/emote`; usage string from jar plugin.yml). Permission `ia.user.iaemote`. Per emote: `ia.user.iaemote.use.<emote>` (e.g. `ia.user.iaemote.use.yes`). The jar also references `ia.user.iaemote.others`.
- API events: `dev.lone.itemsadder.api.Events.PlayerEmotePlayEvent` / `PlayerEmoteEndEvent`.

### A6. `.player_animations` file format (VERIFIED from jar `internal/player/player.player_animations`)
Plain JSON, produced by the Blockbench plugin (not by ItemsAdder at load; ItemsAdder only reads it):
```json
{"rotationMode":"precise",
 "bones":[{"name":"hat_slot","boneType":"hatPivot","parents":[],"pos":[0,-0.4755,-0.0125],"rot":[0,0,0],"scales":["1-1-1"]}, ...9 bones],
 "animations":[{"name":"idle","animType":"idle","maxDistance":1.5,"loopMode":"loop","length":4,
   "bones":{"hat_slot":{"keyframes":[{"pos":[0,-0.4755,-0.0125],"rot":[0,0,0],"scale_str":"1-1-1","scale":[1,1,1]}, ...]}, ...},
   "effects":[...]}]}
```
Bones: hat_slot, left_arm_slot, parm_left_3, parm_right_4, pbody_2, phead_0, pleg_left_1, pleg_right_5, right_arm_slot. Keyframes are sampled per frame (0.05 s grid, 20 fps). `scale_str` is "x-y-z". Matching keys are written by `animationFileBuilder.ts`. A direct generator can bypass Blockbench, but the transform conventions (negated rotations, head Y offset, rounding) need checking against the plugin source and ideally against round-trips of the jar's own `player.player_animations` before trusting.

### A7. 1.21.4+ vs legacy emote systems (DOC README.md, faq/emotes-issues.md)
- Modern: `emotes.1_21_4_plus_modern_method: true`. Needs client 1.21.4+. Shows armor equipment, items in hands and helmet, slim arms; works with shader mods; async; no vanilla shader overwritten; no issue with placed player heads. It is the only method supported on MC 26.1.
- Legacy: `emotes.legacy_shaders: true` + `emotes.1_21_5_to_1_21_9_shaders: true`. Clients 1.17-1.21.3 (and 1.21.5-1.21.9 via the second flag). Overwrites vanilla shaders (broken by Optifine/Iris/other shader packs), doesn't show armor, only mainhand/offhand/helmet. 1.21.9+ clients with the 1_21_5_to_1_21_9 flag render the head stretched.
- The jar ships shader overlays `internal/shaders/armors_emotes/ia_overlay_{1_21_5,1_21_6_plus,26_1_plus}` and `internal/shaders/emotes/...` for the legacy path, and `internal/player/1_21_4_plus/_iainternal/textures/item/player_model/player_model_pixel.png` for the modern one.

---------------------------------------------------------------------------
## B. ItemsAdder items (DOC, Wiki-ItemsAdder: adding-content/items/armors.md, item-properties/resource.md, modern-items-creation.md, plugin-usage/beginners/configs-and-resourcepack.md)

### B1. Contents layout (method 1, simplest)
```
plugins/ItemsAdder/contents/<ns>/configs/*.yml
plugins/ItemsAdder/contents/<ns>/models/item/<name>.json
plugins/ItemsAdder/contents/<ns>/textures/item/<name>.png
plugins/ItemsAdder/contents/<ns>/textures/armor/<armor>/layer_1.png, layer_2.png
```
Method 2 (the "most complete" one, the default) is `contents/<ns>/resourcepack/assets/<ns>/{models,textures}/...` with `contents/<ns>/configs`. Do not mix methods in one namespace. Every yml needs:
```yaml
info:
  namespace: my_items
```
Lowercase only, no special characters in namespaces, item ids, textures, models.

### B2. 3D model item, 1.21.4+ modern way (ItemsAdder >= 4.0.13)
```yaml
items:
  modern_model:
    name: Modern Model
    graphics:
      model: item/modern_model        # models/item/modern_model.json
```
`material` is optional and defaults to `paper`. Optional `graphics.icon` shows a different inventory texture. Texture-only: `graphics: {texture: item/modern_texture}`. Block-like multi-face: `graphics.textures: {north:..., south:..., ...}`.

### B3. 3D model item, classic `resource` form (for < 1.21.4 clients; still works)
```yaml
  resource:
    material: DIAMOND_SWORD
    generate: false
    model_path: item/floating_sword
    # optional: model_id: 4000   (then run /iacleancache items after changing an existing id)
```
Model JSON must use namespaced texture refs: `"textures": {"0": "my_items:item/custom_item_1"}` (texture at `contents/my_items/textures/item/custom_item_1.png`).

### B4. Wearable 3D hat (armors.md "Extra: Custom 3D helmet")
```yaml
info:
  namespace: my_items
items:
  test_3d_helmet:
    display_name: Test 3D Helmet
    resource:
      generate: false
      model_path: item/test_3d_helmet
      material: PAPER
    durability:
      max_durability: 1562           # durability on custom helmets needs ItemsAdder 4.0.8+
    behaviours:
      hat: true
```
Warnings from the wiki: only items equipped on the head can be 3D (Minecraft limitation); the material must be something like PAPER, not a helmet material, or the 3D model is not shown when equipped. Do not set `equipment.id` on a 3D helmet (modern armor page: "omit equipment.id so the custom model path is used"). There is no `equipment slot head` key for hats: the hat mechanism is `behaviours.hat: true`, and `slot: head` is only used by `specific_properties.armor` (legacy armor). The modern form with `graphics: {model: ...}` plus `behaviours: {hat: true}` should work the same way but is not shown on the wiki (unverified).

### B5. Custom wearable armor, 1.21.4+ (modern, recommended; client 1.21.2+ renders `equippable`)
```yaml
equipments:
  my_armor_1:
    type: armor
    layer_1: armor/my_armor_1/layer_1      # humanoid (helmet/chest/boots) layer
    layer_2: armor/my_armor_1/layer_2      # leggings layer
items:
  my_armor_1_chestplate:
    name: My Armor 1 Chestplate
    material: IRON_CHESTPLATE
    graphics:
      texture: item/my_armor_1_chestplate
    durability:
      max_durability: 165
    equipment:
      id: my_armor_tutorial:my_armor_1      # <namespace>:<equipments key>
      slot_attribute_modifiers:
        armor: 1
```
Layer textures: `contents/<ns>/textures/armor/my_armor_1/`. The modern method does not support animated or emissive armor textures. HD layers must keep vanilla proportions and use power-of-two sizes (e.g. 64x32). Legacy `armors_rendering` / `legacy_armor_renderings` (renamed in 4.0.9) with `specific_properties.armor.{slot,custom_armor}` is for <= 1.21.3 and supports animated/emissive.

---------------------------------------------------------------------------
## C. Blockbench project format

Sources: https://blockbench.net/wiki/docs/bbmodel/ (says "There is no complete specification of the JSON format"); Blockbench source https://github.com/JannisX11/blockbench (master `ec0b282`, package version 5.2.2, release v5.2.2 published 2026-10-08), `js/formats/bbmodel.js`, `js/formats/java/java_block.ts`, `js/io/io.js`. Everything below marked VERIFIED was also run: I built the web app from that commit (`node build.js --target=web`, no problems) and drove it with playwright-core and system Chrome.

### C1. bbmodel top level (VERIFIED: `bbmodel.js` `const FORMATV = '5.0'` and compiled output)
`Codecs.project.compile()` output keys, in order: `meta, name, model_identifier, visible_box, variable_placeholders, multi_file_ruleset, variable_placeholder_buttons, timeline_setups, unhandled_root_fields, resolution, elements, groups, outliner, textures, animations`.
```json
{"meta":{"format_version":"5.0","model_format":"free","box_uv":false},
 "name":"t","resolution":{"width":16,"height":16},
 "elements":[{"name":"cube","type":"cube","uuid":"<uuid>","from":[0,0,0],"to":[4,4,4],"origin":[0,0,0],"rotation":[0,0,0],
              "box_uv":false,"autouv":0,"color":0,
              "faces":{"north":{"uv":[0,0,4,4],"texture":0},"east":{},"south":{},"west":{},"up":{},"down":{}}}],
 "groups":[{"name":"bone","uuid":"<uuid>","origin":[0,0,0],"rotation":[0,0,0],"color":0,"export":true,"visibility":true,"children":["<element uuid>"]}],
 "outliner":[{"uuid":"<group uuid>","isOpen":true,"children":["<element uuid>", {"uuid":"<child group>","children":[]}]}],
 "textures":[ ... ],
 "animations":[{"uuid":"..","name":"a","loop":"loop","length":1,
                "animators":{"<group uuid>":{"name":"bone","type":"bone",
                  "keyframes":[{"channel":"rotation","data_points":[{"x":0,"y":0,"z":0}],"uuid":"..","time":0,"interpolation":"linear"}]}}}]}
```
- Since 5.0, groups are in a separate `groups[]` array (objects: uuid, name, origin, rotation, color, export, visibility, ...); `outliner[]` is only the tree of `{uuid, isOpen, children:[uuid-string | nested outliner object]}`. Older files (<5.0) have full group objects nested in `outliner` (the `.iaentitymodel` plugin still writes that form).
- Since 5.0, keyframe values are no longer inverted (older files had position X, rotation X/Y inverted; the loader converts when `format_version < 5.0`). Wiki: https://blockbench.net/wiki/docs/bbmodel/ . `bbmodel.js` line ~72 does the migration. A loader rejects files with `format_version` newer than 5.0.
- `meta.model_format` = Format id. Known ids (VERIFIED `Formats[...]` exist): `free` (Generic Model), `bedrock`, `java_block`, `bedrock_block`, `skin`; others include `modded_entity`, `optifine_entity`, `ia/iaentitymodel` (plugin).
- `meta.box_uv`: false for per-face UV (use this for everything we generate).
- `name` is ignored/overwritten with the file name when loading from disk (4.10 note).

### C2. Textures (VERIFIED, `Texture.getSaveCopy()` keys)
`name, path, folder, namespace, id, group, scope, width, height, uv_width, uv_height, particle, use_as_default, layers_enabled, sync_to_project, file_format, render_mode, render_sides, wrap_mode, pbr_channel, fps, force_translucent, frame_time, frame_order_type, frame_order, frame_interpolate, visible, internal, saved, uuid, source`.
- `source` = `data:image/png;base64,...` (written when "embed textures" is on or `internal: true`). With `path`/`relative_path` + no `source`, Blockbench loads the file from disk (app only).
- `id` is the face texture index string: `faces.*.texture` is the numeric index into this array.
- `width/height` = actual image px; `uv_width/uv_height` = UV space (usually 16 for Java item models; per-texture UV size since 4.9).
- Animated textures: `frame_time` (ticks per frame), `frame_order_type` ("custom"|"loop"|"backwards"|"back_and_forth"), `frame_order` (string like "0 1 2 1"), `frame_interpolate`; frames stacked vertically in the image.
- `folder` + `namespace` determine the Java export path: with `folder:"item"`, `namespace:"my_ns"` the Java export wrote `"textures":{"0":"my_ns:item/tex"}` (VERIFIED).

### C3. Official CLI? NO (for the stable release)
- No CLI in v5.2.2: `package.json` scripts are dev/serve/build-web/build-electron etc. `electron/main.js` has only a small argument set.
- Open PR "Add stateless headless CLI" https://github.com/JannisX11/blockbench/pull/3668 (created 2026-08-08, branch `feat/headless-cli`, NOT merged, `merged_at` null): `Blockbench --headless --input creature.bbmodel --script transform.js --output creature_modified.bbmodel`.
- Closed PR #2667 "Improved Command Line Interface" only added options like `--no-auto-update`, `--install-custom-plugins`. Open issue #1764 "CLI for conversion between file types".

### C4. Headless web app: YES (VERIFIED)
I ran it with Playwright, no display needed: serve the repo root, then drive the page. Build: `git clone --depth 1 https://github.com/JannisX11/blockbench && npm install && node ./build.js --target=web` (about 1.4 s, writes `dist/bundle.js`), `python3 -m http.server 3999`. The hosted https://web.blockbench.net also works but this sandbox pinned a local build.
```js
const { chromium } = require('playwright-core');   // executablePath '/usr/local/bin/google-chrome', args ['--no-sandbox']
await page.goto('http://localhost:3999/index.html');
await page.waitForFunction(() => typeof window.loadModelFile === 'function' && !!window.Codecs && !!window.Formats);
await page.evaluate(() => {
  loadModelFile({name:'t.bbmodel', path:'t.bbmodel', content: JSON.stringify(model), no_file:true}); // js/io/io.js, picks Codecs.project by extension
  const bbmodel = JSON.parse(Codecs.project.compile());       // re-export as bbmodel 5.0
  const javaJson = Codecs.java_block.compile();               // Java block/item model JSON string
});
```
Result observed: `Blockbench.version` "5.2.2"; globals present: `loadModelFile, newProject, setupProject, Codecs, Formats, Format, Project, Texture, Animation, Cube, Group, Outliner`. `Codecs` keys: project, java_block, bedrock_voxel_shape, bedrock_entity_file, bedrock, bedrock_old, obj, gltf, fbx, collada, stl, modded_entity, optifine_entity, optifine_part, skin_model, image. Equivalent lower-level calls: `Codecs.project.load(modelObject, {path, no_file:true})` then `Codecs.project.parse(...)`; `setupProject('java_block')` / `newProject('free')` start empty projects. Texture images decode asynchronously, so wait ~500 ms after loading before compiling Java output. A script-defined plugin (e.g. `iaentitymodel.js`) can be loaded in the page via `new Plugin().loadFromFile({name, path, content}, true)` in the same way `io.js` does for dropped plugin files (I did not test loading it).

Java export test (VERIFIED): loading a `java_block` project with a cube `from [-20,0,0] to [40,4,4]`, rotation [10,33,5], then `Codecs.java_block.compile()` gave:
```json
{"format_version":"26.3","credit":"Made with Blockbench","textures":{"0":"my_ns:item/tex"},
 "elements":[{"from":[-20,0,0],"to":[40,4,4],"rotation":{"x":10,"y":33,"z":5,"origin":[8,8,8]},"faces":{...}}],
 "groups":[{"name":"g","origin":[8,8,8],"scope":0,"color":0,"children":[0]}]}
```
Note: Blockbench does not clamp on compile. The `from/to` stayed at -20/40, so validate bounds ourselves. A cube whose faces have no texture is omitted from the export (the first test without a texture produced no elements). The `groups` key is Blockbench metadata, not read by Minecraft.

---------------------------------------------------------------------------
## D. Java item model constraints by version

Sources: Minecraft Wiki raw wikitext https://minecraft.wiki/w/Model?action=raw and https://minecraft.wiki/w/Items_model_definition?action=raw (the HTML pages return 403; `?action=raw` with a browser User-Agent works). Plus Mojang snapshot article text (Xyrios changelog mirror https://xyrios.com/minecraft/tools/changelog/25w46a) and Blockbench `java_block.ts`.

### D1. Element bounds
`from` / `to`: "Values must be between -16 and 32" (Model page). Blockbench enforces the same in `java_block` `cube_size_limiter.coordinate_limits: [-16, 32]` (checks `to/from +- inflate`, i.e. an element can extend to a 48-px-wide span).

### D2. Element rotation: relaxed in 2 steps
Version history from the Model page:
- Before 1.21.6: single axis (`axis` + `angle`), angle in {-45,-22.5,0,22.5,45}. Wiki: "The rotation of objects are now limited to one directional rotation per object in increments of 22.5 degrees" (old history).
- **1.21.6** (snapshot 25w16a): "Block model rotations are no longer limited to multiples of 22.5." `elements[].rotation.angle` can be any angle from -45 to +45 (still a single axis). Source: https://minecraft.wiki/w/Java_Edition_25w16a (raw wikitext).
- **1.21.11** (snapshot 25w46a, 2025-11-11): "Block model elements can now be rotated around multiple axes... Existing restriction for angle value limiting them to [-45, 45] has been removed." New `rotation.x`, `rotation.y`, `rotation.z` fields (floats, default 0), applied in order X, then Y, then Z. `axis`/`angle` still work and take precedence if both sets exist. Source: https://www.minecraft.net/en-us/article/minecraft-snapshot-25w46a and the Xyrios mirror above.
Format for 1.21.11+:
```json
"rotation": {"x": 10, "y": 33, "z": 5, "origin": [8, 8, 8]}
```
Implication for a 1.21.4+ target: a pack that must load on 1.21.4-1.21.10 clients needs single-axis, |angle| <= 45, and for 1.21.4-1.21.5 clients also multiples of 22.5. Otherwise bake extra rotations into nested rotation of the vertices (not possible for cuboids) or only target 1.21.11+. Reported failure when the new format loads on older versions: the model becomes the error/missing model (Blockbench issue #3200: https://github.com/JannisX11/blockbench/issues/3200). Blockbench's `java_block_version` setting automatically goes to '1.21.11' when a loaded model uses x/y/z, and its exporter writes the multi-axis form only when `!Format.rotation_limit` (>= 1.21.11) and `rotation.positiveItems() > 1 || any |v| > 45`; otherwise it emits `{axis, angle, origin}` using the dominant axis (`java_block.ts` lines ~247-260). `rotation_snap` (22.5 steps) is only applied when `java_block_version == '1.9.0'`. Related: issue #2754, #3146.

### D3. Display transforms (Model page; Blockbench `display_mode.js`)
- Contexts: `thirdperson_righthand, thirdperson_lefthand, firstperson_righthand, firstperson_lefthand, gui, head, ground, fixed, on_shelf` (on_shelf added in 1.21.9).
- `translation`: values clamped to -80..80. `scale`: values above 4 are shown as 4 (max 4). Blockbench's UI clamps `limitNumber(..., -80, 80)` and `0..4` (display_mode.js ~1517).
- `rotation` is `[x,y,z]` degrees. Translations are applied before rotations. A `display` entry that omits translation/rotation/scale does not inherit missing parts from the parent.
- 1.21.4+: models are only used when referenced from `items/` or `blockstates/`. The `overrides` section of models was removed in 1.21.4.
- Items-model-level `transformation` field added in 26.1 (applied after the model's display transform).

### D4. `head` display context on an item in the helmet slot
- Used for "items equipped on the heads of certain mobs" (Model page; the wiki itself flags players as `info needed`). In vanilla, item models worn in the head slot are rendered by `CustomHeadLayer` with `ItemDisplayContext.HEAD` (the 1.21.5+ class has an inner record `CustomHeadLayer.Transforms(float yOffset, float skullYOffset, float horizontalScale)`, listed at https://mappings.dev/1.21.5/net/minecraft/client/renderer/entity/layers/CustomHeadLayer$Transforms.html, and constants `ITEM_SCALE`/`SKULL_SCALE`, https://mappings.dev/1.21.11/net/minecraft/client/renderer/entity/layers/CustomHeadLayer.html).
- UNVERIFIED (numbers from memory of vanilla source, could not fetch source): player head is rendered after translating to the head pivot, then `translate(0, -0.25, 0)`, rotate Y 180, `scale(0.625, -0.625, -0.625)`. That puts the model's 16x16x16 block centre (8,8,8) at the head centre, 4 px above the neck pivot, drawn at 10/16 size (a full-block 16 px model becomes 10 px wide, vs the 8 px head). A cube from [0,0,0]-[16,16,16] is thus 1.25x the head width, centred on the head. Check this in-game before relying on it.
- Default `head` display transform of `item/generated` (flat items) is `rotation [0,180,0], translation [0,13,7], scale [1,1,1]` (https://raw.githubusercontent.com/misode/mcmeta/assets/assets/minecraft/models/item/generated.json). Blockbench's own default for custom 3D models is `rotation [0,0,0], translation [0,0,0], scale [1,1,1]` (display_mode.js ~190), so a custom model with an empty `display.head` renders centred on the head at the scale above.
- Blockbench's head preview camera targets `[0,22,0]` on its player/zombie reference, which lines up with the head centre.
- Practical approach for the converter: author the hat so its block-space centre (8,8,8) is the head centre; use `display.head.scale` (e.g. 1.6 gives 16 px per block = 16/10) to match Bedrock persona units, and verify in game. Value range for scale is 0..4, so 1.6 is fine.

### D5. `assets/<ns>/items/<id>.json` (1.21.4+, snapshot 24w45a)
Items model definition (https://minecraft.wiki/w/Items_model_definition):
```json
{
  "model": {"type": "minecraft:model", "model": "<ns>:item/<name>"}
}
```
Root fields: `model` (required), `hand_animation_on_swap` (bool, default true), `oversized_in_gui` (bool, default false; 1.21.6), `swap_animation_scale` (float, default 1.0; 1.21.11). `minecraft:model` also takes `tints[]`. Other types: composite, condition, select, range_dispatch (with `custom_model_data`), empty, bundle/selected_item, special. The `minecraft:item_model` component on an item selects `assets/<ns>/items/<id>.json`. Vanilla example: `assets/minecraft/items/paper.json` = `{"model":{"type":"minecraft:model","model":"minecraft:item/paper"}}` (misode/mcmeta). ItemsAdder generates these for `graphics:` items, so we only need to ship `models/item/*.json` plus textures through ItemsAdder's `contents/<ns>/`.

### D6. Animated item textures
Allowed (https://minecraft.wiki/w/Resource_pack, "Texture animation" section): all textures stitched to an atlas support animation, explicitly including "Block and item textures". Put `<tex>.png.mcmeta` next to the PNG (`stone.png` -> `stone.png.mcmeta`), frames stacked vertically (or horizontally / in a grid with `width`/`height`), all frames equal size. Blockbench Java format has `animated_textures: true` and `texture_mcmeta: true` and exports `frame_time`, `frame_order`, `frame_interpolate` as the mcmeta. Not supported for modern ItemsAdder armor layers (wiki).

---------------------------------------------------------------------------
## Not found / unverified
- ItemsAdder wiki HTML pages (403); used the public GitHub source of the wiki instead.
- The newer "recoded" ItemsAdder Blockbench plugin (itemsadder-blockbench-releases) source and format; only the older public `itemsadder-entity` was read. Release 1.3.5 of that repo is current but I did not diff it against `main`.
- Exact vanilla `CustomHeadLayer` numeric constants (D4).
- A round-trip of the `.player_animations` generator against Blockbench; format documented from the jar sample and the exporter code only.
- No in-game check of any ItemsAdder behaviour (no server or client available).

# Oraxen — research for Bedrock-persona → Java cosmetics (MC 1.21.4+, Paper)

Sources (fetched 2026-11-08; no JAR inspected):
- [D] Current docs source: https://github.com/oraxen/docs.oraxen.com (raw `.mdx` under `docs/`), rendered at https://docs.oraxen.com/
- [S] Plugin source (public): https://github.com/oraxen/oraxen (branch `master`)
- The old repo https://github.com/oraxen/documentation is stale (last push 2025-01-02); use docs.oraxen.com repo.

## 1. Version / MC support
- Latest release **v1.220.1**, published 2026-10-14 — https://api.github.com/repos/oraxen/oraxen/releases/latest ; `pluginVersion=1.220.1` in https://raw.githubusercontent.com/oraxen/oraxen/master/gradle.properties
- "Oraxen includes support for versions from **1.20.1** up to **26.3**." Paper plugin only (not Spigot/CraftBukkit); Paper forks incl. Folia OK. — [D] docs/introduction/index.mdx
- Paid plugin (Spigot / BuiltByBit). Same page.

## 2. Item config location & schema
- Items: `plugins/Oraxen/items/*.yml` (any filename; each top-level key = item ID). — [D] docs/configuration/items/index.mdx
- **Section keys are lowercase** in current docs/defaults: `pack:`, `components:`, `mechanics:`; properties `material`, `itemname`, `displayname` (deprecated), `customname`, `lore`, `unbreakable`, `unstackable`, `color`, `template`, `excludeFromInventory`, `excludeFromCommands`, `AttributeModifiers`, `Enchantments`, `ItemFlags`, `PersistentData`. — [D] docs/configuration/items/data/properties.mdx; default https://raw.githubusercontent.com/oraxen/oraxen/master/src/main/resources/items/hats.yml
- `itemname` uses MiniMessage, recommended on 1.20.5+:
```yaml
myitem:
  material: PAPER
  itemname: "<red>My Cool Item"
  lore:
    - "<gold>My Cool Item"
```
- `template: true` on a base item makes it reusable; `template: base_sword` inherits.
- `pack:` keys ([D] docs/configuration/items/appearance.mdx): `model` (existing model path), `gui_model` (separate GUI model, 1.21.4+), `generate_model` (default false), `textures` (list → layer0.. or named map), `parent_model` (default `item/generated`), `generated_model_path`, `custom_model_data`, `models`, `blocking_*`, `pulling_*`, `charged_*`, `firework_*`, `cast_*`, `damaged_*`, `exclude_from_predicates`, `exclude_from_item_model`, `oversized_in_gui`, `hand_animation_on_swap`, `swap_animation_scale`. **There is no `pack.item_model` key**; item_model is auto-generated or set via `components.item_model`.
```yaml
# existing JSON model
my_item:
  material: PAPER
  pack:
    model: weapons/swords/ice_sword
# generated from texture(s)
my_item:
  pack:
    generate_model: true
    parent_model: item/generated
    textures:
      - weapons/swords/ice_sword
```

## 3. Resource-pack layout & namespaces
- Plugin pack dir: `plugins/Oraxen/pack/` with shortcut folders `models/`, `textures/` (also `lang`, `font`, `sounds`) and `uploads/` (ZIP/folder packs). [D] appearance.mdx, usage/merging.mdx
- Model/texture refs in YAML **and inside model JSON** are relative to those folders, **no namespace, no `.json`/`.png`**. [D] usage/tutorials/a7k2m.mdx: "Oraxen models do not require a namespace… Do not include `textures/` or the `.png` extension." Docs JSON example:
```json
{ "textures": { "0": "furniture/wooden_chair" } }
```
- Source confirmation: `models|textures|lang|font|sounds` folders under `pack/` are written to `assets/minecraft` ([S] src/main/java/io/th0rgal/oraxen/pack/generation/ResourcePack.java ~line 552: `folder.getName().matches("models|textures|lang|font|sounds") ? "assets/minecraft" : ""`). So `pack/models/cosmetics/hat.json` → `assets/minecraft/models/cosmetics/hat.json`.
- Full namespaces: put files under `plugins/Oraxen/pack/assets/<ns>/...` ("Direct Folder" merge). [D] usage/merging.mdx. `generated_model_path` accepts `oraxen:weapons`.
- Lowercase-only paths required. [D] docs/faq.mdx
- Imported packs: ZIP/folder in `pack/uploads/`, merged alphabetically, last wins; only `assets/`, `pack.mcmeta`, `pack.png` considered.
- Blockbench: export "Minecraft Java Block/Item" JSON + PNG (not .bbmodel). [D] a7k2m.mdx

## 4. item_model vs CustomModelData (1.21.4+)
`plugins/Oraxen/settings.yml` ([D] docs/usage/settings.mdx):
```yaml
Pack:
  generation:
    appearance:
      item_properties: true   # DEFAULT. minecraft:item_model = oraxen:<item_id>; writes assets/oraxen/items/<item_id>.json
      model_data_ids: false   # string CMD "oraxen:<item_id>" + minecraft:select in assets/minecraft/items/<material>.json (only items with pack.custom_model_data)
      model_data_float: false # float CMD + range_dispatch (only items with pack.custom_model_data)
      generate_predicates: false
```
- Default on 1.21.4+ is **item_model** with auto-generated item definitions; no CMD needed. Systems can be combined. Manual override: `components: { item_model: "oraxen:weapons/flame_blade" }` ([D] data/components.mdx). `pack.exclude_from_item_model: true` drops the component.

## 5. Head-worn 3D cosmetic
- Oraxen's own default hats: `material: PAPER` + `components.equippable.slot: HEAD` + `pack.model` — [S] https://raw.githubusercontent.com/oraxen/oraxen/master/src/main/resources/items/hats.yml. The `hat` mechanic is `@Deprecated(since="1.21.2")` ([S] HatMechanicFactory.java).
- Omit `equippable.model` for a 3D helmet → no armor texture under it. [D] tutorials/h2k8m.mdx: "Helmets support 3D models and therefore do not require armor-layer textures." Other slots do NOT render 3D models (vanilla limit).
- `equippable` keys: `slot` (required: HAND, OFF_HAND, FEET, LEGS, CHEST, HEAD, BODY, SADDLE), `model`, `equip_sound`, `dispensable`, `swappable`, `damage_on_hurt`, `camera_overlay`, `allowed_entity_types`. 1.21.2+. Parser: [S] items/ItemComponents.java `parseEquippableComponent`.

## 6. Custom armor (equipment assets)
```yaml
CustomArmor:
  type: COMPONENT        # COMPONENT | TRIMS | NONE
  auto_select_type: true
  disable_leather_repair: true
  component_settings:
    auto_assign_component: true  # derives equippable from ID suffix _helmet/_chestplate/_leggings/_boots
```
- Textures (exact suffixes; shared prefix = set name): `plugins/Oraxen/pack/textures/armor/ruby_armor_layer_1.png` (helmet/chestplate/boots), `ruby_armor_layer_2.png` (leggings), ~64x32. [D] h2k8m.mdx
- Generated: `assets/oraxen/equipment/<prefix>.json` (1.21.4+; `assets/oraxen/models/equipment/` below) with `humanoid` + `humanoid_leggings` layers → `texture: oraxen:<prefix>`; textures moved to `assets/oraxen/textures/entity/equipment/humanoid/<prefix>.png` and `.../humanoid_leggings/<prefix>.png` (`wings/` for `*_elytra.png`). [S] utils/customarmor/ComponentArmorModels.java
```yaml
ruby_chestplate:
  itemname: "<gradient:#ff1744:#9c0025>Ruby Chestplate</gradient>"
  material: PAPER            # avoids vanilla armor texture underneath
  components:
    equippable:
      slot: CHEST
      model: oraxen:ruby
  pack:
    generate_model: true
    parent_model: "item/generated"
    textures:
      - armor/ruby_chestplate
```
Same for `_helmet` HEAD, `_leggings` LEGS, `_boots` FEET (keep `model: oraxen:ruby`). Elytra: `material: ELYTRA`, `equippable: {slot: CHEST, model: oraxen:magic_elytra}`, wing texture `default/armors/magic_elytra.png` ([D] tutorials/39d3x.mdx; [S] items/armors.yml).

## 7. Back cosmetics
- **Yes: Oraxen has its own `backpack_cosmetic` mechanic** — packet-based armor stand showing the item model on players (and equipped armor stands). [D] docs/configuration/items/mechanics.mdx (`backpack_cosmetic`); [S] mechanics/provided/cosmetic/backpack/BackpackCosmetic{Mechanic,Manager}.java (defaults offset y=0.3 z=-0.3, scale 1.0, view_distance 48).
```yaml
leather_backpack:
  material: LEATHER_CHESTPLATE
  pack:
    generate_model: true
    parent_model: item/generated
    textures:
      - leather_backpack
  mechanics:
    backpack_cosmetic:
      slot: CHEST            # slot the item must be in; INVENTORY = anywhere except hands
      offset: { x: 0.0, y: 0.2, z: -0.2 }
      scale: 0.8
      view_distance: 48
      hide_while_swimming: true
      hide_while_gliding: true
      # also: model, hide_in_spectator, small, visible_to_self
```
- Global: `backpack_cosmetic: {enabled: true, armor_stand_enabled: true, armor_stand_range: 128}` in mechanics config.
- Separate `backpack` mechanic = storage GUI (use `unstackable: true`).
- ModelEngine: docs only cover merging ModelEngine's pack for mobs (`pack/uploads/*.zip`, `Pack.import.remove_core_shaders_from_imported_packs: true`). [D] compatibility/modelengine.mdx. HMCCosmetics: no page in the docs compatibility tree (not documented).

## 8. Emotes / player animation
- None found. Grep of all docs for emote/animation → only consumable/hand-swap animation. Glyphs are text, not player animation.

## 9. Display transforms
- Via model JSON `display` block only. No YAML key for per-slot transforms of normal items (only global vanilla shield/bow/crossbow `*_display` strings in settings.yml). `pack.gui_model` (1.21.4+) lets GUI use a different model. [D] appearance.mdx, usage/settings.mdx
- Head context name is `head` in items-model `display_context` (Minecraft Wiki https://minecraft.wiki/w/Items_model_definition#display_context — not re-fetched).

## 10. Commands / pack generation / delivery
- `/oraxen` (aliases `/o`, `/oxn`): `give <targets> <item> [amount]`, `inventory|inv`, `reload <items|pack|hud|recipes|configs|messages|paintings|discs|all>` (alias `rl`), `remove-defaults`. [D] usage/commands.mdx. Tutorials: `/oraxen reload all` then `/oraxen give @s <id>`.
- Pack built on start/reload at `plugins/Oraxen/pack/pack.zip` (FAQ troubleshooting). `Pack.upload.type`: `polymath` (default, free `atlas.oraxen.com`), `lobfile`, `s3`, `self-host`, `external` (custom `HostingProvider`); `Pack.dispatch` controls sending; `Pack.generation.generate: false` disables; `multi_version_packs` makes separate ≤1.21.3 / 1.21.4+ packs (needs ViaVersion); `unprotected-location` exports readable zip; obfuscation NONE|SIMPLE|FULL. [D] usage/settings.mdx, usage/hosting.mdx
- Bedrock: no native Geyser support; BedrockGen recommended. [D] compatibility/bedrock/index.mdx

## 11. Limitations relevant to cosmetics
- Only HEAD can render a 3D model; chest/legs/feet are flat layer textures.
- Equippable/equipment assets need 1.21.2+ (OK for 1.21.4+); `hat` mechanic deprecated.
- Layer filenames must end `_armor_layer_1.png` / `_armor_layer_2.png`; lowercase paths only.
- `backpack_cosmetic` is armor-stand/packet based — adjust only via `offset`/`scale`; no bone attachment/animation.
- Paid, Paper-only.

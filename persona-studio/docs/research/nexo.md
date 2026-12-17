# Nexo — research for Bedrock-persona → Java cosmetics (MC 1.21.4+, Paper)

Sources (fetched 2026-11-08; no JAR inspected; Nexo plugin source is NOT public):
- [D] Docs (GitBook, raw markdown by appending `.md`): https://docs.nexomc.com/ ; index https://docs.nexomc.com/llms.txt ; repo https://github.com/Nexo-MC/Nexo-Documentation
- [P] Product page https://nexomc.com/products/nexo ; changelog https://nexomc.com/changelog ; Maven https://repo.nexomc.com/releases/com/nexomc/nexo

## 1. Version / MC support
- Latest **Nexo v1.29.1** (stable, Oct 6 2026); 1.29 Oct 4 2026. [P] https://nexomc.com/changelog , https://mvnrepository.com/artifact/com.nexomc/nexo
- Requires **Paper / Folia 1.21.4+** (€19.99). [P] https://nexomc.com/products/nexo
- Version table [D] https://docs.nexomc.com/version-support : 26.3 → 1.29+, 26.2 → 1.25+, 26.1–26.1.2 → 1.22+, 1.21.11 → 1.16+, 1.21.10 → 1.13+, 1.21.8 → 1.10+, 1.21.4/1.21.5 supported; 1.21.1–1.21.3 only Nexo ≤1.24.
- 1.29 changelog: "Replaced automatic CustomArmor detection with an explicit `CustomArmor.id` per item", "Removed the TRIMS CustomArmor; entire CustomArmor setting is now gone as we only have COMPONENT type", `disable_enchanting` → `Components.enchantable: 0`. [P] changelog. **Older tutorials (armorname_armortype ID pattern) are outdated for 1.29.**

## 2. Item config location & schema
- Items: `plugins/Nexo/items/*.yml` (Nexo inventory GUI groups by filename). [D] https://docs.nexomc.com/configuration/plugin-settings , /general-usage/commands
- **Section keys are capitalized**: `Pack:`, `Components:`, `Mechanics:`, `CustomArmor:`, `ItemModel:` (builder), `AttributeModifiers`, `Enchantments`, `PersistentData`, `ItemFlags` (use `Components.tooltip_display` on 1.21.5+). Plain keys: `itemname` (MiniMessage), `material` (**defaults to PAPER**), `color`, `lore`, `unbreakable`, `excludeFromInventory`, `template`/`templates` (placeholders `<item_id>`, `<item_id_capitalized>`, `<lore>`). [D] https://docs.nexomc.com/configuration/items
```yaml
my_item:
  itemname: "<red><bold>Example"
  material: WOODEN_SWORD
```
- `Pack` keys seen in docs ([D] /configuration/items, /configuration/items/item-appearance): `model`, `texture`/`textures`, `parent_model`, `custom_model_data`, `oversized_in_gui`, `dyeable_model`/`dyeable_texture`, `blocking_model`, `pulling_models`, `charged_model`, `firework_model`, `cast_model`, `damaged_models`, `composite_models`. Docs show **no `generate_model` key** — specifying `texture` (+ optional `parent_model`, default generated) makes Nexo generate the model; specifying `model` uses your JSON.
```yaml
my_item:
  Pack:
    parent_model: "custom/items/generated_elite"
    texture: custom/items/elite_zombie_walk
    custom_model_data: 452
```
- ItemModel Builder: `ItemModel:` top-level section (`type: composite|select|condition|range_dispatch|reference|empty|special`) builds an items-definition from config without a JSON file. [D] /configuration/items/itemmodel-builder

## 3. Resource-pack layout & namespaces
- Vanilla layout under `plugins/Nexo/pack/assets/<namespace>/{models,textures,items,equipment,...}`; **no shortcut folders** (unlike Oraxen): "instead of `pack/models`, Nexo uses `pack/assets/minecraft/models`". [D] https://docs.nexomc.com/migrate/oraxen-nexo
- Third-party pack: drop ZIP or folder in `plugins/Nexo/pack/external_packs` (auto-merged; or `Plugin.import.from_location/from_url` in settings.yml). [D] /configuration/resourcepack, /general-usage/faq
- References are `namespace:path/file` without extension; namespace optional only for `assets/minecraft`. [D] https://docs.nexomc.com/general-usage/faq
```yaml
myitem:
  Pack:
    # assets/minecraft/models/item/paper.json
    model: minecraft:item/paper.json
    # assets/nexo/textures/item/nexo_defaults/forest_axe.png
    texture: nexo:item/nexo_defaults/forest_axe
```
  (item models: `assets/NS/items/PATH.json` → `item_model: NS:PATH`; the doc example shows a `.json` suffix in `model:` but states "without the extension" elsewhere — omit it.)
- Built-in namespace `nexo`. Obfuscation `NONE|SIMPLE|FULL` (`Pack.obfuscation.type`, `cache: true`); PackSquash supported.

## 4. item_model vs CustomModelData
[D] https://docs.nexomc.com/general-usage/faq/itemmodels-vs.-custommodeldata
```yaml
# plugins/Nexo/settings.yml
Pack:
  generation:
    prefer_item_models: true
```
then `/nexo reset_custom_model_data` and `/nexo reload`. Item example:
```yaml
myitem:
  Pack:
    model: mymodel
  Components:
    item_model: nexo:mymodel
```
- Without `prefer_item_models`, Nexo uses CustomModelData on the vanilla item; **setting `Components.item_model` manually (with no CMD specified) makes Nexo create the item definition for you.** Default item model key if generated is `nexo:<item_id>`. [D] components.md footnote: "Nexo will make this for you if you manually set this property in your item, and do not have CustomModelData specified, or you have enabled `Pack.generation.prefer_item_models`". Docs "heavily recommend" item_model on 1.21.4+.
- Custom data component: `Components.custom_model_data: {floats: [...], colors: [...], strings: [...], flags: [...]}`.
- `nexo:empty` item model = invisible item. [D] /configuration/items/item-appearance

## 5. Head-worn 3D cosmetic
[D] https://docs.nexomc.com/configuration/custom-armors ("3D Helmets"): "A helmet using a 3D model does not need a `CustomArmor`-section. It only needs an Equippable-Component without an `asset_id`."
```yaml
forest_helmet:
  itemname: "Forest Helmet"
  material: CHAINMAIL_HELMET
  Pack:
    model: nexo:item/nexo_armor/forest_helmet
  Components:
    equippable:
      slot: HEAD
```
- With a non-wearable base like PAPER the slot must be set manually (as above). Changelog 1.29.x: "Armor asset-ids only being dropped for helmets that use a 3D `Pack.model`" (fixed). [P] changelog
- `Components.equippable` keys [D] /configuration/items/components: `slot`, `asset_id`, `camera_overlay`, `equip_sound`, `allowed_entity_types`, `dispensable`, `swappable`, `damage_on_hurt`:
```yaml
my_item:
  Components:
    equippable:
      slot: HEAD
      #asset_id: minecraft:example   # "If using a 3D Model for helmet, do not specify this field"
      #camera_overlay: minecraft:example
      #equip_sound: item.armor.equip_chain
      #allowed_entity_types: [PLAYER, SKELETON]
      #dispensable: true
      #swappable: true
      #damage_on_hurt: true
```
- Different model in GUI vs worn: select-on-`display_context` JSON in `assets/<ns>/items/<id>.json`, referenced via `Components.item_model: namespace:mymodel` (docs example on item-appearance page).

## 6. Custom armor (equipment assets)
[D] https://docs.nexomc.com/configuration/custom-armors (current, 1.29+). `CustomArmor.id` per piece; same id = one EquipmentModel; `layer1` (helmet/chest/boots), `layer2` (leggings) on any piece; Nexo sets `Equippable.asset_id: nexo:<id>` and slot from material (PAPER needs manual slot); don't use a vanilla asset id; generated at `assets/nexo/equipment/<id>.json`, and an existing file at that path is used instead.
```yaml
forest_helmet:
  itemname: "Forest Helmet"
  material: CHAINMAIL_HELMET
  Pack:
    texture: nexo:item/nexo_armor/forest_helmet
  CustomArmor:
    id: forest
    layer1: nexo:item/nexo_armor/forest_armor_layer_1
    layer2: nexo:item/nexo_armor/forest_armor_layer_2
forest_chestplate:
  itemname: "Forest Chestplate"
  material: CHAINMAIL_CHESTPLATE
  Pack:
    texture: nexo:item/nexo_armor/forest_chestplate
  CustomArmor:
    id: forest
```
(leggings/boots likewise). PAPER-based variant:
```yaml
forest_helmet:
  material: PAPER
  CustomArmor:
    id: forest
  Components:
    equippable:
      slot: HEAD
      #asset_id: nexo:forest   # added by Nexo if not specified
```
- Elytra: `CustomArmor: {id: forest_elytra, elytra: nexo:item/nexo_armor/forest_elytra}` (own id required; add `glider` component if material isn't ELYTRA). [D] /configuration/custom-elytras-1.21.2+
- Also documented: custom mob armor, saddles (1.21.5+), harness (1.21.6+). The exact internal layer-key names written into the equipment JSON (humanoid/humanoid_leggings) are not shown in docs; Nexo writes the JSON itself.

## 7. Back cosmetics
- **No cosmetic back-attachment mechanic.** Nexo's `Mechanics.backpack` is a storage GUI (rows/title/sounds/blacklist). [D] https://docs.nexomc.com/mechanics/all-mechanics.md
```yaml
backpack:
  itemname: backpack
  material: PAPER
  Components:
    max_stack_size: 1
  Mechanics:
    backpack:
      rows: 4
      title: "<red>Backpack"
```
- Documented integrations: ModelEngine (auto-imports ModelEngine's pack, strips core shaders by default; `Pack.import.modelengine.exclude_shaders`), MythicMobs, MythicCrucible, MMOItems. [D] llms.txt index, /compatibility/modelengine-custom-mobs. HMCCosmetics is **not mentioned** in the Nexo docs index. A third-party vendor page (Phoenix Plugins) says its pack ships an `nexo_config` folder to merge into HMCCosmetics' folder (https://www.phoenixplugins.com/docs/models/cosmetics/medieval-sets/setup-with-hmccosmetics) — no YAML shown, so format unverified.

## 8. Emotes / player animation
- No player-animation system. "Emotes" in Nexo/Scaffolding = glyph emojis (chat text) only. [D] /addons/scaffolding/emotes-and-glyphs

## 9. Display transforms
- Model JSON `display` block (Nexo has no YAML key for display transforms). Item-model definitions can switch models per `display_context` (e.g. `gui`, `head`, thirdperson) via `select` — docs example on item-appearance page; contexts list https://minecraft.wiki/w/Items_model_definition#display_context (not re-fetched). ItemModel Builder can express the same in YAML.

## 10. Commands / pack generation / delivery
- `/nexo` (aliases `/n`, `/nx`): `inventory|inv`, `give <item> [amount] [player]`, `drop`, `take`, `dumpitem <id>`, `dye`, `iteminfo`, `pack <player>`, `update item <player>`, `reset_custom_model_data`, `debug`, `version`, `reload [items|pack|recipes|configs|dialogs]` (plain reload = full: items, recipes, pack; pack reload regenerates and may resend). [D] https://docs.nexomc.com/general-usage/commands . Permissions `nexo.command.*`.
- Pack server `Pack.server.type`: `NONE`, `POLYMATH` (atlas.nexomc.com), `SELFHOST` (port 8082, `public_address`), `LOBFILE` (API key), `S3`, custom `NexoPackServer`. Changelog mentions a newer `HERMES` type (not in docs page). NexoProxy avoids resends on Velocity. [D] /configuration/resourcepack ; [P] changelog
- Bedrock: Scaffolding add-on converts items/armor/glyphs/emotes for Geyser. [D] /general-usage/faq

## 11. Limitations relevant to cosmetics
- Only HEAD slot gets 3D (vanilla); chest/legs/feet = layer textures.
- 1.29 broke old armor config: explicit `CustomArmor.id` required; PAPER armor needs manual slot; never use vanilla `asset_id`.
- No back-attachment cosmetics or emotes (use HMCCosmetics / ModelEngine-style plugins separately).
- `Components.item_model` must be set (or `prefer_item_models: true`) to avoid CMD-on-vanilla-material overrides; pre-1.21.4 clients not supported by item models.
- Closed-source, paid; Paper/Folia 1.21.4+ only.


---------------------------------------------------------------------------
## Addendum (2026-11-10): checked against the supplied Nexo 1.8 JAR

The notes above were written from documentation for Nexo 1.29. The JAR supplied for this project is **1.8**
(`paper-plugin.yml`: `version: '1.8'`, NMS modules `v1_20_R3` … `v1_21_R4`, i.e. up to 1.21.4). Decompiled with CFR;
where the JAR and the notes above disagree, the JAR wins for 1.8:

- `ItemParser` reads the capitalised sections `Pack`, `Mechanics`, `Components`, plus `itemname` (falls back to
  `displayname`) and `material` (default PAPER).
- `NexoMeta.packInfo` keys: `model`, `parent_model`, `texture(s)`, `custom_model_data`, …, `CustomArmor`. There is
  no `generate_model`: a model is generated only when `model` is absent and textures are present.
- `Pack.model: <ns>:<path>` resolves to `plugins/Nexo/pack/assets/<ns>/models/<path>.json`.
- `ComponentParser.parseEquippableComponent` reads `slot`, `model`, `camera_overlay`, `equip_sound`,
  `allowed_entity_types`, `dispensable`, `swappable`, `damage_on_hurt`. The equipment asset key is **`model`** in
  1.8 (the current docs call it `asset_id`). A head-worn 3D item sets only `slot: HEAD`.
- For 1.21.4 `ModernVersionPatcher` rewrites `minecraft:items/<material>.json` into a `range_dispatch` on
  CustomModelData. `item_model: nexo:<id>` definitions are generated only for dyeable/throwing models, so a
  hand-written `Components.item_model` would point at nothing. There is no `prefer_item_models` setting in 1.8.
  The exporter therefore writes no `item_model` and no CustomModelData and lets Nexo assign them.
- `PackValidator`: warns on non-power-of-two textures; replaces textures larger than 512 px with a placeholder
  unless the texture has an `.mcmeta` (animated sheets do). `Pack.obfuscation.type` defaults to SIMPLE.
- Mechanics present: armor_effects, soulbound, itemtype, custom, commands, backpack (storage GUI only), misc,
  trident, furniture, noteblock, stringblock, chorusblock, custom_block, thor, lifesteal, energyblast, witherskull,
  fireball, smelting, harvesting, repair. No back cosmetic, no hat mechanic, no player animations.
- Commands: `/nexo give <item> [amount] [player]`, `/nexo reload [items|pack|recipes|configs|all]`.
- `NexoItems.itemFromId` exists, which is what HibiscusCommons' `nexo:<id>` hook calls.

# HMCCosmetics (Remapped) — research for Persona → Java cosmetics export

Researched 2026-11-08 from official docs + official GitHub source only (no JAR available).
Source tags: **[D:x]** = docs page, **[S:x]** = source file at the cloned commit.

- D = `https://docs.hibiscusmc.com/hmccosmetics%20remapped/<page>` (the docs root URL itself 404s; sub-pages work)
- S = `https://github.com/HibiscusMC/HMCCosmetics/blob/remapped/<path>` (default branch is `remapped`, commit `4bfdc52`, 2026-11-05)
- SC = `https://github.com/HibiscusMC/HibiscusCommons/blob/master/<path>` (commit `9cae6e0`, 2026-11-05)

## 1. Version, MC support, dependencies

| Fact | Value | Source |
|---|---|---|
| Latest GitHub **release** | `v2.8.2` (2025-12-17) | `gh api repos/HibiscusMC/HMCCosmetics/releases` |
| Source HEAD version | `2.9.3` (unreleased tag; README + `build.gradle.kts` `version = "2.9.3"`) | S:build.gradle.kts, S:README.md |
| Compiled against | Paper API `1.21.4-R0.1-SNAPSHOT`, Java 21 | S:gradle/libs.versions.toml |
| plugin.yml `api-version` | `1.20` | S:build.gradle.kts (`apiVersion = "1.20"`) |
| **Hard dependency** | `HibiscusCommons` (`depend = listOf("HibiscusCommons")`), built against 0.9.3 (HEAD of Commons = 0.9.4) | S:build.gradle.kts, S:gradle/libs.versions.toml |
| Soft deps | Nexo, BetterHud, ModelEngine, Oraxen, ItemsAdder, Geary, HMCColor, WorldGuard, MythicMobs, PlaceholderAPI, SuperVanish, PremiumVanish, LibsDisguises, Denizen, MMOItems, Eco | S:build.gradle.kts |
| MC versions known to HibiscusCommons NMS layer | enum `MinecraftVersion`: 1.20.4, 1.20.6, 1.21 … 1.21.11, 26.1, 26.1.1, 26.1.2, 26.2, 26.3 (modules `v1_21_R3` … `v26_3_R1`) | SC:common/src/main/java/me/lojosho/hibiscuscommons/nms/MinecraftVersion.java |
| Packet library | **No PacketEvents / ProtocolLib.** All packets are sent through HibiscusCommons' own NMS handlers (`NMSHandlers.getHandler().getPacketBuilder()/getPacketSender()`). | S:cosmetic/types/CosmeticBackpackType.java |
| Resource pack | HMCC does **not** host/deliver a pack for you (only the Nexo hook generates assets for HMCC's own menu shading). Your pack must be delivered by your server/item plugin. | S:hooks/resourcepack/HookNexo.java |
| Dev builds / paid | Plugin is premium (Spigot 100107, Polymart 1879); source is public | S:README.md |

### Item reference syntax (`item.material`)
Resolved in `Hooks.getItem(raw)`: no `:` → vanilla `Material` name; otherwise split once on `:` → `<hook>:<rest>`, hook looked up case-insensitively. (SC:.../hooks/Hooks.java L121-137)

From D:Compatible-Plugins:
```yaml
material: nexo:<itemid>
material: oraxen:<my_oraxen_item>
material: itemsadder:<my_ia_namespace>:<my_ia_item>
material: mythicmobs:<itemid>
material: mmoitems:<type>:<itemid>
material: craftengine:<id>:<itemid>      # docs wording; source below shows it is craftengine:<namespace>:<path>
material: denizen:<denizen_script_item>
material: eco:<item_lookup>
```
Source confirms (SC:hooks/items/HookCraftEngine.java): `CraftEngineItems.byId(Key.of(itemId))` where `itemId` is everything after `craftengine:` → write **`craftengine:persona:hat_foo`** (namespace:path). Hook ids registered in source: `itemsadder`, `oraxen`, `nexo`, `craftengine`, `mythicmobs`, `MMOItems`, `denizen`, `Eco`, `geary`, plus `HMCCosmetics` (`material: hmccosmetics:<cosmeticId>` returns that cosmetic's item — used by menus).

### Vanilla-item keys under `item:` (D:serializers/items; S in SC:config/serializer/ItemSerializer.java)
`material`, `amount`, `name` (MiniMessage), `lore` (+`lore-append`: OVERRIDE|APPEND_TOP|APPEND_BOTTOM), `model-data` (int → CustomModelData), `model-id` (string → `item_model` component, **1.21.4+ only**, ignored below), `tooltip-style`, `hide-tooltip`, `unbreakable`, `glowing`, `nbt-tag`, `enchants`, `remove-enchants`, `item-flags`, `texture`/`owner` (heads), `color` (`"#RRGGBB"` or `{red,green,blue}`).
`model-id` parsing (SC:util/ItemBuilder.java `setModelItemId`): `"ns:path"` is split on `:` into `[namespace, path]` (only 2 segments; a path containing `:` is truncated); with no `:` the namespace defaults to the HibiscusCommons plugin name. So use `model-id: "persona:hats/foo"` (path may contain `/`).

## 2. Cosmetic config

Location: `plugins/HMCCosmetics/cosmetics/**/*.yml` (and `.yaml`). The folder is walked recursively; **each top-level key is a cosmetic id** (S:cosmetic/Cosmetics.java `setup()` L67-100). Reload with `/cosmetic reload`. Shipped example: S:common/src/main/resources/cosmetics/defaultcosmetics.yml.

### Slots (S:cosmetic/CosmeticSlot.java L15-22)
Registry (case-insensitive): `HELMET, CHESTPLATE, LEGGINGS, BOOTS, MAINHAND, OFFHAND, BACKPACK, BALLOON`.

- **There is no `EMOTE` slot in current source** (see §4).
- **`MAINHAND` is registered but has no cosmetic type mapping** — `CosmeticProvider.MAPPINGS` only maps HELMET/CHESTPLATE/LEGGINGS/BOOTS/OFFHAND → `CosmeticArmorType`, BACKPACK → `CosmeticBackpackType`, BALLOON → `CosmeticBalloonType` (S:cosmetic/CosmeticProvider.java). A `slot: MAINHAND` cosmetic throws "Unknown slot … for mapping" and is skipped. Docs likewise list only 7 types (D:cosmetics/Cosmetic-Types).

### Common keys (S:cosmetic/Cosmetic.java L64-89)
| Key | Meaning |
|---|---|
| `slot` | required, see above |
| `permission` | optional string; blank/absent = no permission needed |
| `dyeable` | bool, default false; needs a tintable base material (D:FAQ) |
| `item` | `ItemSerializer` section (keys above); if invalid → BARRIER "Undefined Item Display" |

### HELMET (D:cosmetics/Hats — verbatim)
```yaml
beanie:
  slot: HELMET
  permission: "hmccosmetics.beanie"
  dyeable: true
  item:
    material: LEATHER_HORSE_ARMOR
    model-data: 2
    name: "<rainbow>Beanie Hat</rainbow>"
    lore:
      - ""
      - "<gray>A basic beanie!"
    amount: 1
```
Mechanism: a fake item is sent in an equipment packet for the player's head slot (viewers only; the real helmet stays in the inventory) (D:cosmetics/Hats; S:CosmeticArmorType.dispatchUpdate → `HMCCPacketManager.equipmentSlotUpdate`).

### CHESTPLATE / LEGGINGS / BOOTS / OFFHAND (D:cosmetics/Equipment — verbatim)
```yaml
chestplate:
  slot: CHESTPLATE
  permission: "hmccosmetics.chestplate"
  item:
    material: DIAMOND_CHESTPLATE
    name: "<blue>Chestplate"
    amount: 1
pants:
  slot: LEGGINGS
  permission: "hmccosmetics.pants"
  item:
    material: DIAMOND_LEGGINGS
    name: "<blue>Pants"
    amount: 1
boots:
  slot: BOOTS
  permission: "hmccosmetics.boots"
  item:
    material: DIAMOND_BOOTS
    name: "<blue>Boots"
    amount: 1
lantern_cosmetic:
  slot: OFFHAND
  permission: "hmccosmetics.lantern_cosmetic"
  item:
    material: PAPER
    model-data: 5
    name: "<blue>Lantern Cosmetic"
    amount: 1
```
For armor-trim/equippable-rendered armor, the item's material/components decide appearance; HMCC passes the item through unchanged on 1.21.4+ except optional copy of glider (`add-elytra-componnt`, chestplate only) and damage/max_damage (`passthrough-damage`) from the real equipped item (S:CosmeticArmorType.getItem). OFFHAND cosmetics are hidden temporarily when the player holds a real offhand item (`slot-options.offhand.require-empty: true`) (D:Equipment, S:config.yml).

### BACKPACK (D:cosmetics/Backpack — verbatim)
```yaml
backpack:
  slot: BACKPACK
  permission: "hmccosmetics.backpack"
  item:
    material: PAPER
    model-data: 4
    name: "<blue>Backpack"
    amount: 1
```
First-person variant (verbatim, D:Backpack):
```yaml
backpack:
  slot: BACKPACK
  permission: "hmccosmetics.backpack"
  height: 5
  item:
    material: PAPER
    model-data: 4
    name: "<blue>Backpack"
    amount: 1
  firstperson-item: # This is a second backpack you need to configure
    material: PAPER
    model-data: 8
    name: "<white>Backpack"
    amount: 1
```
Backpack-specific keys (S:CosmeticBackpackType ctor L35-42): `firstperson-item` (item section) and `height` (int, **default 5 — only read when `firstperson-item` is present**; otherwise internally -1). `future_wings` and `jetpack` in the shipped config are just BACKPACKs with first-person items — **HMCC has no separate "wings" slot; wings = backpack**.

#### How backpacks are anchored / positioned (important for the model's `head` display transform)
- **Docs:** "BACKPACK Cosmetics work by attaching an armor stand to the player that automatically rotates with them." (D:Backpack). FAQ: "the backpack isn't actually mounted to your player and rather is connected to an armorstand, you need to translate the model down … click on the head slot [Display tab in Blockbench] and adjust the Y of the backpack to be much lower, usually near your players feet." (D:FAQ "My backpack is in the wrong position / above my head").
- **Source (S:user/manager/UserBackpackManager.java, S:util/packets/HMCCPacketManager.java):**
  - Packet-only (no server entity) **invisible ArmorStand** (`getInvisibleArmorStandData()`: metadata idx0 = `0x20` invisible [`0x21` = invisible+on-fire when `backpack-prevent-darkness: true`], idx15 = `0x10` **marker**). The cosmetic item is put in its **HEAD** equipment slot.
  - The stand is sent as a **passenger of the player** via a mount packet (`buildEntityMountPacket(player, [existing passengers…, standId])`); `backpack-force-riding-packet: true` by default.
  - Each tick/move: stand teleported to `player.getLocation() + (0, 2, 0)` and `setRotation((int) yaw)` — **yaw only, no pitch**, so it turns with the body (S:CosmeticBackpackType.dispatchMove).
  - Player's `Attribute.SCALE` is copied to the stand, so the model scales with player scale.
  - **First-person:** the owner does not see the normal backpack stand chain; instead a chain of `height` invisible **area-effect-cloud** passengers is stacked (player → cloud1 → cloud2 … → stand) which lifts the stand `height` clouds higher so it leaves the camera; the owner's stand wears `firstperson-item`, everyone else sees `item` (S:UserBackpackManager.spawn L91-105, CosmeticBackpackType.dispatchUpdate L104-122). Docs: first-person model must be "shifted … significantly lower" than the normal one; if the display translation range is not enough use the Blockbench "lower the model" trick (imgur link in doc). Docs caution: in 1.20.2+ resource-pack changes limited how far item translations go, so first-person backpacks may be unable to look correct.
  - **Inference (not stated in docs/source):** because the item is rendered in the stand's HEAD slot, the model is positioned by the item model's `display.head` transform (the Blockbench Display "head" slot named in the FAQ). Anchor point = armor-stand head position of a (non-small) stand riding the player, so the model origin sits above the player's head by default → apply a large negative Y translation (docs give no numeric value) to bring it to torso/feet height. Expect to tune empirically in-game. Docs give no numeric offsets beyond `height`.
- Backpack/balloon are returned as AIR while cosmetics are hidden (`/cosmetic hide`, wardrobe transitions, emotes, etc.) (S:user/CosmeticUser.getUserCosmeticItem L385-388).

### BALLOON (for completeness; D:cosmetics/Balloons not fetched; S:defaultcosmetics.yml)
```yaml
kite:
  slot: BALLOON
  permission: "hmccosmetics.kite"
  model: kite        # ModelEngine model id; without ModelEngine falls back to `item`
  item: { material: PAPER, model-data: 7, name: "<blue>Kite", amount: 1 }
```
Config: `balloon-offset: 0.5,3,0.5`, lead on by default (S:config.yml).

## 3. Menus, permissions, commands

Menu files: `plugins/HMCCosmetics/menus/*.yml`; **menu id = file name** (e.g. `defaultmenu_hats`); `config.yml: default-menu: defaultmenu_hats`. A cosmetic is **not** shown until you add a `type: cosmetic` item to a menu (D:menus/GUI-Configuration). Menu-level optional `permission:` (S:gui/Menu.java L72, L152: players without it get `no-permission`; ops bypass).

Cosmetic menu entry (D:menus/GUI-Configuration, verbatim):
```yaml
beanie:
  slots:
    - 0
  item:
    material: hmccosmetics:beanie
    lore:
      - ""
      - "<gray>Enabled: <#6D9DC5>%HMCCosmetics_equipped_beanie%"
      - "<gray>Allowed: <#6D9DC5>%HMCCosmetics_unlocked_beanie%"
  type: cosmetic
  cosmetic: beanie
```
Menu skeleton (D example + S:menus/defaultmenu_hats.yml):
```yaml
title: "<white>Persona Hats"
rows: 6
permission: hmccosmetics.menu.default   # optional
items:
  <item_key>:
    slots: [1]            # also ranges "7-10"
    item: {...}
    type: cosmetic        # or empty
    cosmetic: <cosmetic id>
    priority: 1
    equipped-item: {...}  # shown when equipped
    locked-item: {...}    # shown when no permission
  next_page:
    slots: [26]
    item: { material: PAPER, name: "<blue>Next" }
    type: empty
    actions:
      any:
        - "[MENU] other_menu_file_name"
        - "[SOUND] minecraft:ui.button.click 1 1"
```
Action ids in source (S:gui/action/actions, written `[ID] args`): `menu`, `close`, `sound`, `message`, `player-command`, `console-command`, `equip`, `unequip`, `equip-random`, `hide`, `show`, `toggle`. Menu item types: only `cosmetic` and `empty` exist (S:gui/type/types).

Commands (D:Commands, S:command/CosmeticCommand.java L46-61; aliases `/cosmetic`, `/cosmetics`): `/cosmetic` (open default menu), `reload`, `apply <id> [player] [color]`, `unapply <slot|all> [player]`, `menu [menu] [player]`, `wardrobes <wardrobe>`, `dye <slot> [color]`, `hide|show|toggle [player]`, `dataclear`, `setwardrobesetting`, `disableall`, `hiddenreasons`, `clearhiddenreasons`, `debug`, `dump`; `-s` flag = silent. Programmatic equip: `/cosmetic apply <id> <player> -s` (needs `hmccosmetics.cmd.apply`, **and** the cosmetic's own permission if set).

Permissions (S:build.gradle.kts `permissions {}`): default **true**: `hmccosmetics.cmd.default|apply|unapply|dye|wardrobe|menu`, `hmccosmetics.emote.shiftrun`, `hmccosmetics.cmd.emote`; default **op**: reload, playemote(.other), hide/show/toggle(.other), dataclear, setwardrobesetting, debug, disableall, etc. Per-cosmetic permission = whatever string is in `permission:`; HMCC registers it dynamically (`Cosmetics.refreshPermissions`). `cosmetic-settings.force-permission-join: true` re-checks perms on join.

## 4. Emotes
- **Deprecated.** D:cosmetics/Emotes: "Deprecated feature: … scheduled for removal in future versions. Emotes don't work on any version that's newer than 1.20.2." Required `.bbmodel` in an `emotes/` folder and:
```yaml
handstand:
  slot: EMOTE
  animation: handstand
```
- **Source:** no `EMOTE` in `CosmeticSlot`, no emote cosmetic type, no emotes folder code. `HiddenReason.EMOTE` exists only so cosmetics hide while an **ItemsAdder** emote plays (HibiscusCommons re-fires `PlayerEmotePlayEvent/EndEvent` as `HibiscusPlayerEmotePlayEvent/EndEvent`; S:listener/PlayerGameListener.java L389-402; SC:hooks/items/HookItemAdder.java). WorldGuard flag `emotes-enable` exists (D:Compatible-Plugins).
- **Modern alternative:** none inside HMCC. Use ItemsAdder's own emote system (HMCC will auto-hide cosmetics during it). For ItemsAdder, D:Emotes tells you to set `entities.custom-entities.emotes: false` in IA's config when HMCC emotes are used (legacy only). → **Do not export emotes to HMCC.**

## 5. Wardrobe
Config: `plugins/HMCCosmetics/wardrobes/*.yml` (S:wardrobes/defaultwardrobe.yml; docs show same under a `wardrobes:` key in config.yml — older layout):
```yaml
default:
  distance: -1
  permission: "hmccosmetics.wardrobe.default"
  default-menu: defaultmenu
  npc-location: {world: "world", x: 0, y: 0, z: 0, yaw: 0, pitch: 0}
  viewer-location: {world: "world", x: 5, y: 0, z: 5, yaw: 0, pitch: 0}
  leave-location: {world: "world", x: 5, y: 5, z: 5, yaw: 0, pitch: 0}
```
Rendering (S:user/manager/UserWardrobeManager.java L138-190): a **packet-only fake player NPC** (named "Mannequin", `EntityType.PLAYER`, own UUID, copies viewer skin/scale) is spawned at `npc-location` and wears the cosmetics through equipment packets; the viewer is moved to `viewer-location` camera, rotates the NPC (`rotation-speed: 3`), Shift leaves to `leave-location`. Backpack stand is re-mounted on the NPC; balloon leashed to NPC. Open with `/cosmetic wardrobes <id>`. D:wardrobes/wardrobe-setup confirms only the 3 locations.

## 6. Known limitations / gotchas
- Creative mode turns fake head/armor items into real items; mitigated by `cosmetic-settings.destroy-loose-cosmetics: true`. Affects HELMET/CHESTPLATE/LEGGINGS/BOOTS only (D:FAQ, D:Limitations).
- Client-only enchant effects don't apply unless `slot-options.<slot>.add-enchantments: true` (D:Limitations).
- Backpack is an armor-stand rider, not a real attachment: needs per-model display translation; model may sit above the head (D:FAQ). First-person backpacks limited since 1.20.2 (D:Backpack).
- Dyeable cosmetics need a tintable base (`LEATHER_HORSE_ARMOR`, potion, …) — `PAPER` will not tint (D:FAQ).
- Backpack/balloon are **entities**: plugins/WorldGuard regions that cancel entity spawns break balloons (leash only) (D:FAQ). Backpack stands are packets, so unaffected.
- Emote shader files break player heads on 1.19.4+; delete `assets/shaders/core/rendertype_entity_translucent*` (D:FAQ).
- Only one BACKPACK, one HELMET etc. per player (slot = one cosmetic). `MAINHAND` unusable. No EMOTE.
- Item hooks need the item plugin to be loaded first (`HookFlag.LATE_LOAD`, hook becomes active on the plugin's load event: `ItemsAdderLoadDataEvent`, `NexoItemsLoadedEvent`, `CraftEngineReloadEvent`). If the item doesn't resolve → AIR / "Undefined Item Display".
- Menu `material: hmccosmetics:<id>` shows the cosmetic's own item (incl. its model) — convenient for exports.
- `/cosmetic reload` reloads cosmetics/menus; changes to item-plugin packs need that plugin's own reload.

## 7. Templates for a Persona → HMCC exporter (1.21.4+, item_model based; no custom plugin items needed)

HELMET:
```yaml
persona_hat_<id>:
  slot: HELMET
  permission: "hmccosmetics.persona_hat_<id>"
  item:
    material: PAPER
    model-id: "persona:hats/<id>"      # -> assets/persona/items/hats/<id>.json (1.21.4 item model definition)
    name: "<white><Hat Name>"
    amount: 1
```
BACKPACK with first-person (wings/capes/backpacks):
```yaml
persona_back_<id>:
  slot: BACKPACK
  permission: "hmccosmetics.persona_back_<id>"
  height: 5
  item:
    material: PAPER
    model-id: "persona:back/<id>"
    name: "<white><Name>"
    amount: 1
  firstperson-item:
    material: PAPER
    model-id: "persona:back/<id>_fp"   # same model with much lower display.head translation Y
    name: "<white><Name>"
    amount: 1
```
Menu entry:
```yaml
persona_hat_<id>:
  slots:
    - 0
  item:
    material: hmccosmetics:persona_hat_<id>
    lore:
      - ""
      - "<gray>Enabled: <#6D9DC5>%HMCCosmetics_equipped_persona_hat_<id>%"
      - "<gray>Allowed: <#6D9DC5>%HMCCosmetics_unlocked_persona_hat_<id>%"
  type: cosmetic
  cosmetic: persona_hat_<id>
```
If instead using an item plugin: `material: itemsadder:persona:hat_<id>` / `oraxen:hat_<id>` / `nexo:hat_<id>` / `craftengine:persona:hat_<id>` (drop `model-id`).

Not verified (no JAR / no running server): in-game offsets; whether `model-id` renders on a `PAPER` in the head slot of a rider stand (standard vanilla behaviour for non-armor items in head slot, but not tested); exact numeric translation for backpacks.

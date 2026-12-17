# Oraxen 1.220.1 — installation

1. Copy `Oraxen/items/` and `Oraxen/pack/` into `plugins/Oraxen/` (merge with the existing folders).
2. Run `/oraxen reload all`; Oraxen rebuilds and re-sends its resource pack.
3. Get an item with `/oraxen give <player> persona_<id>`.

### Head pieces
`components.equippable.slot: HEAD` without an equipment model makes the client draw the 3D item model on the head.
Equip by right-click or through the helmet slot. Requires a 1.21.2+ server (this export targets 1.21.4+).

### Back pieces
Back pieces use Oraxen's built-in `backpack_cosmetic` mechanic: put the item in the **chestplate slot through the
inventory** (right-click equip does not trigger the mechanic). Oraxen shows the item on an invisible armor stand riding
the player. The mechanic must be enabled in `mechanics.yml` (`backpack_cosmetic.enabled: true`). Oraxen does not apply
the mechanic's `offset`/`scale` settings, so the position is baked into each model's `display.head`; edit the
attachment in Persona Studio and export again to move a piece.

### Not supported by Oraxen
Player emotes. Export those with ItemsAdder.

### What is in this package

- `_persona_studio/<id>/` holds the editable Blockbench projects (`<id>.bbmodel` = the piece in player space,
  `<id>.java.bbmodel` = the exported Java item model with its display settings) and the inventory icon. These are
  for editing only; the server does not need them.
- `_persona_studio/report.json` lists every cosmetic, how it was exported and why.
- Inventory icons are **rendered pictures** of each model (`_icon.png`, transparent background). The 3D model is still
  what players see when the item is worn, held, dropped or placed in an item frame.
- Models target Minecraft **1.21.11** (cube rotations use multi-axis angles: clients older than 1.21.11 will not load these models, so export for the oldest client version you allow).

### Limits that come from Minecraft, not from the files

- Java renders 3D item models on the **head slot only**. Hats, masks and crowns are worn natively. Back pieces need an
  armor-stand attachment. Shirts, trousers, boots and arm pieces follow limbs in Bedrock; Java cannot attach models to
  limbs without a custom player model, so those are exported as display items (placeable in item frames or held).
- Animated textures play at the frame time chosen at export (default 2 ticks per frame); persona files do not store a speed.
- Nothing here replaces an in-game check: join with a real client and look at each piece once.

# ItemsAdder 4.0.18 — installation

1. Copy `ItemsAdder/contents/persona/` into `plugins/ItemsAdder/contents/`.
2. Run `/iazip` (new models and textures need a pack rebuild), then rejoin or accept the pack.
3. Get an item with `/iaget persona:<id>`, for example `/iaget persona:<id>`.

### Head pieces
Items with `behaviours.hat: true` go on the head by right-clicking or by placing them in the helmet slot. The model is
positioned through its `display.head` transform so that it sits where the Bedrock piece sat.

### Back cosmetics through HMCCosmetics

Wings, backpacks and other back pieces are attached by **HMCCosmetics** (with HibiscusCommons). Copy the `HMCCosmetics/`
folder from this package into `plugins/`. The cosmetics reference this plugin's items, so the item plugin must load first.

- Open the menu with `/cosmetic menu persona_backpacks`, or equip directly with `/cosmetic apply <cosmetic id> [player]`.
- Each cosmetic needs its permission `hmccosmetics.cosmetic.<cosmetic id>`. HMCCosmetics registers these as **OP-only** by
  default: grant `hmccosmetics.cosmetic.*` (e.g. `/lp group default permission set hmccosmetics.cosmetic.* true`), or
  delete the `permission:` lines to make the cosmetics free for everyone.
- After `/iazip` or `/iareload`, run `/cosmetic reload` so HMCCosmetics picks up the new items.
- Do not install this companion file together with a standalone HMCCosmetics export of the same cosmetics: both define
  the same cosmetic ids and the last file loaded wins.
- The back piece rides an invisible armor stand mounted on the player. It keeps its place while standing and walking;
  while sneaking it sits about 5 px lower and does not lean with the body, and it turns with the player's look direction.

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

# Nexo 1.8 — installation

1. Copy `Nexo/items/persona_cosmetics.yml` into `plugins/Nexo/items/` and `Nexo/pack/assets/persona/` into `plugins/Nexo/pack/assets/`.
2. Run `/nexo reload all`; Nexo regenerates and re-sends its resource pack.
3. Get an item with `/nexo give persona_<id> [amount] [player]`.

Nexo's default pack delivery (`Pack.server.type: POLYMATH` in `settings.yml`) uploads the generated resource pack to
Nexo's public host. Switch to `SELFHOST` (or `NONE`) first if these assets must stay on your own machines.

### How the models are bound
Each item points at its own model with `Pack.model: persona:item/persona/<id>`. Each item also sets
`Components.item_model: persona:<id>`, which selects the item definition shipped in `pack/assets/persona/items/<id>.json`:
the rendered picture in inventories, the 3D model everywhere else.
Nexo 1.8 validates packs on load: animated sheets ship with their `.png.mcmeta`, which exempts them from the 512 px texture limit.

### Head pieces
`Components.equippable.slot: HEAD` with no equipment model makes the client draw the 3D item model on the head.

### Not supported by Nexo
Back attachment (handled by the HMCCosmetics companion below) and player emotes (export those with ItemsAdder).

### Back cosmetics through HMCCosmetics

Wings, backpacks and other back pieces are attached by **HMCCosmetics** (with HibiscusCommons). Copy the `HMCCosmetics/`
folder from this package into `plugins/`. The cosmetics reference this plugin's items, so the item plugin must load first.

- Open the menu with `/cosmetic menu persona_backpacks`, or equip directly with `/cosmetic apply <cosmetic id> [player]`.
- Each cosmetic needs its permission `hmccosmetics.cosmetic.<cosmetic id>`. HMCCosmetics registers these as **OP-only** by
  default: grant `hmccosmetics.cosmetic.*` (e.g. `/lp group default permission set hmccosmetics.cosmetic.* true`), or
  delete the `permission:` lines to make the cosmetics free for everyone.
- After `/nexo reload all`, run `/cosmetic reload` so HMCCosmetics picks up the new items.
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

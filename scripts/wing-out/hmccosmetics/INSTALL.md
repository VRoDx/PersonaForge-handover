# HMCCosmetics 2.9.3 — installation (standalone)

HMCCosmetics does not ship or send resource packs, so this package has two parts.

1. **Resource pack**: zip the *contents* of `resourcepack/` (so that `pack.mcmeta` is at the top of the zip) and serve
   it as your server resource pack, or merge its `assets/persona/` folder into the pack you already send.
2. **Configs**: copy `HMCCosmetics/cosmetics/persona.yml` and `HMCCosmetics/menus/persona*.yml` into `plugins/HMCCosmetics/`.
3. Run `/cosmetic reload`.

Items are vanilla PAPER with `model-id: persona:persona/<id>` (the 1.21.4+ item_model component), so no item plugin is
needed. HibiscusCommons is required by HMCCosmetics itself.

- Menu: `/cosmetic menu persona`. Direct: `/cosmetic apply persona_<id> [player]`.
- Permissions: each cosmetic has `hmccosmetics.cosmetic.persona_<id>`. HMCCosmetics registers these as **OP-only** by
  default: grant `hmccosmetics.cosmetic.*` (LuckPerms: `/lp group default permission set hmccosmetics.cosmetic.* true`)
  or delete the `permission:` lines to make them free.
- HELMET cosmetics are drawn by the client in the head slot. BACKPACK cosmetics ride an invisible marker armor stand
  mounted on the player; they keep their place while standing and walking, sit slightly off while sneaking and turn
  with the player's look direction.
- No `firstperson-item` is set: the wearer sees the normal third-person model. A first-person variant needs its own
  lowered model, which persona files do not provide.

### Not exported for HMCCosmetics
Pieces that follow arms, legs or the torso (no HMCCosmetics slot renders 3D models there) and emotes.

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

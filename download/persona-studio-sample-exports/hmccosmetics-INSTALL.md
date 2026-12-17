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
- HELMET cosmetics are drawn by the client in the head slot. Back pieces (wings, backpacks) are exported as HELMET
  cosmetics whose model is translated behind the torso through `display.head`: they hug the back and lean with the
  body while sneaking. The head slot carries one item at a time, so a back piece and a hat cannot be worn together.
- No `firstperson-item` is set: the wearer sees the normal third-person model. A first-person variant needs its own
  lowered model, which persona files do not provide.

### Not exported for HMCCosmetics
Shirts, trousers and boots (HMCCosmetics' item builder cannot set the equippable component a custom armour layer
needs — export them with ItemsAdder, Oraxen, Nexo or CraftEngine) and emotes.

### What is in this package

- `_persona_studio/<id>/` holds the editable Blockbench projects (`<id>.bbmodel` = the piece in player space,
  `<id>.java.bbmodel` = the exported Java item model with its display settings) and the inventory icon. These are
  for editing only; the server does not need them.
- `_persona_studio/report.json` lists every cosmetic, how it was exported and why.
- Inventory icons are **rendered pictures** of each model (`_icon.png`, transparent background). The 3D model is stillwhat players see when the item is worn, held, dropped or placed in an item frame.
- Models target Minecraft **1.21.4** (cube rotations use single-axis 22.5° steps, which every 1.21.4+ client reads).

### Back pieces (wings, backpacks, capes)

Back pieces are worn **on the head slot** with the model translated behind the torso — the same convention as
ItemsAdder backpacks and commercial wing packs. The piece hugs the back, **leans with the body while sneaking** and
turns with the head. Whatever the model extends past the body silhouette (wide wings, tall backpacks) is visible from
every side; the part sitting directly behind the torso is naturally covered by the body when viewed from the front.

### Shirts, trousers and boots (limb pieces)

Limb pieces are worn on their **own armour slots** (chest / legs / feet) through the 1.21.4+ `minecraft:equippable`
component with a baked **equipment layer** — the same flat armour medium vanilla armour uses. The garment is painted
onto the classic 64x32 armour sheet (torso, arms, legs), so the shirt sits on the chest, the trousers on the hips and
the boots on the feet, and they lean and walk with the player. Unlike wings, a shirt and a hat **can** be worn at the
same time. Two vanilla limits come with the armour medium: the layer is flat (deep 3D shapes are projected onto the
limb boxes; the 3D display model keeps them when the item is held), and armour layers cannot animate, so animated
limb pieces show frame 0 while worn (their icon and held model keep the animation).

### Animated pieces

- Flipbook animations are carried as **animated textures**: the frame strip ships with a `.png.mcmeta` next to it and
  every model face reads its UVs inside one frame, exactly like vanilla animated textures (fire, portal) and like the
  "Animated 3D Items" route of ItemsAdder. Wings, tails, hats and masks animate fully on the player.
- Emotes ship as player animations (ItemsAdder export) and animate the whole skeleton.
- Nothing here replaces an in-game check: join with a real client and look at each piece once.

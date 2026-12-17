# CraftEngine 26.9.2 — installation

1. Copy `CraftEngine/resources/persona/` into `plugins/CraftEngine/resources/`.
2. Run `/ce reload all`; CraftEngine loads the items, rebuilds its resource pack and sends it.
3. Get an item with `/ce item get persona:<id>`.

### Head and back pieces
`data.equippable.slot: head` with no `asset-id` turns off the armor renderer, so the client draws the 3D item model
on the head. This includes **back pieces** (wings, backpacks): their model is translated behind the torso through
`display.head`, so they hug the back and lean with the body while sneaking. Needs a 1.21.2+ server (this export
targets 1.21.4+).

### Shirts, trousers and boots
Limb pieces use CraftEngine's component-based equipment: each item config defines an `equipments:` entry (the baked
armour sheets under `resourcepack/assets/persona/textures/entity/equipment/`) and `data.equippable` with the matching
slot and `asset_id`. The shirt equips on the chest, the trousers on the legs and the boots on the feet, and they lean
and walk with the player. A shirt and a hat can be worn together. Armour layers cannot animate (vanilla limit), so
animated limb pieces show frame 0 while worn.

### Not supported by CraftEngine
Player emotes (export those with ItemsAdder).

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

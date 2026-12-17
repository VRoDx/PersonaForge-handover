# Oraxen 1.220.1 — installation

1. Copy `Oraxen/items/` and `Oraxen/pack/` into `plugins/Oraxen/` (merge with the existing folders).
2. Run `/oraxen reload all`; Oraxen rebuilds and re-sends its resource pack.
3. Get an item with `/oraxen give <player> persona_<id>`.

### Head pieces
`components.equippable.slot: HEAD` without an equipment model makes the client draw the 3D item model on the head.
Equip by right-click or through the helmet slot. Requires a 1.21.2+ server (this export targets 1.21.4+).

### Back pieces
Back pieces (wings, backpacks) also use `components.equippable.slot: HEAD` with the model translated behind the
torso through `display.head` — they lean with the body while sneaking. Equip by right-click or the helmet slot.

### Shirts, trousers and boots
Limb pieces use Oraxen's component armor: the baked armour sheets ship as
`pack/textures/armor/<id>_armor_layer_1.png` (chest / feet) and `_armor_layer_2.png` (legs), Oraxen generates the
equipment asset from them, and `components.equippable` renders it on the matching armour slot — shirt on the chest,
trousers on the legs, boots on the feet, worn by right-click or the armour slots and leaning with the player. A shirt
and a hat can be worn together. Armour layers cannot animate (vanilla limit), so animated limb pieces show frame 0
while worn.

### Not supported by Oraxen
Player emotes. Export those with ItemsAdder.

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

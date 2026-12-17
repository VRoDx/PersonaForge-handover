# ItemsAdder 4.0.18 — installation

1. Copy `ItemsAdder/contents/persona/` into `plugins/ItemsAdder/contents/`.
2. Run `/iazip` (new models and textures need a pack rebuild), then rejoin or accept the pack.
3. Get an item with `/iaget persona:<id>`, for example `/iaget persona:static_cap`.

### Head and back pieces
Items with `behaviours.hat: true` go on the head by right-clicking or by placing them in the helmet slot — this
includes **back pieces** (wings, backpacks): their model is translated behind the torso through `display.head`, so
they hug the back and lean with the body while sneaking, like ItemsAdder backpacks.

### Shirts, trousers and boots
Limb pieces use the modern **equipments** system: each piece has an `equipments:` entry with its armour layer
textures and an armor material (`equipment.id`), so ItemsAdder builds the 1.21.4+ `equippable` component and the
armour layers at `/iazip` time. The shirt equips on the chest, the trousers on the legs and the boots on the feet —
right-click or the armour slots, and they lean and walk with the player. A shirt and a hat can be worn at the same
time. Armour layers cannot animate (vanilla limit), so animated limb pieces show frame 0 while worn.

### Emotes
`persona_emotes.yml` registers 1 emote(s); the keyframes live in
`resourcepack/assets/persona/models/entity/persona_emotes/.player_animations` (a hidden file: keep the leading dot).
`config.yml` must have `entities.custom_entities.enabled: true`, `entities.custom_entities.emotes.enabled: true`
and, for 1.21.4+ clients, `emotes.1_21_4_plus_modern_method: true` (the 4.0.18 default).
Play one with `/iaemote <emote>` (`wave`). Permission: `ia.user.iaemote.use.<emote>`.
A plain `/iareload` is enough after changing emotes only.

### What is in this package

- `_persona_studio/<id>/` holds the editable Blockbench projects (`<id>.bbmodel` = the piece in player space,
  `<id>.java.bbmodel` = the exported Java item model with its display settings) and the inventory icon. These are
  for editing only; the server does not need them.
- `_persona_studio/report.json` lists every cosmetic, how it was exported and why.
- Inventory icons are **rendered pictures** of each model (`_icon.png`, transparent background). The 3D model is stillwhat players see when the item is worn, held, dropped or placed in an item frame.
- Models target Minecraft **1.21.11** (cube rotations use multi-axis angles: clients older than 1.21.11 will not load these models, so export for the oldest client version you allow).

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

### Full-body outfits (suits, dresses, hooded sets)

Bedrock personas ship a whole outfit as ONE piece, but Java renders 3D item models on the **head slot only** — worn
as-is, a suit would show nothing but its hood. Such pieces are therefore exported as the items Java can really wear:
`<id>` keeps the head part (hood / hat), `<id>_top` wears torso + arms on the **chest** armour slot and `<id>_legs`
wears the trousers on the **legs** slot. Equip all of them together for the complete outfit; each item's name names
its part ("— Top", "— Legs").

### Animated pieces

- Flipbook animations are carried as **animated textures**: the frame strip ships with a `.png.mcmeta` next to it and
  every model face reads its UVs inside one frame, exactly like vanilla animated textures (fire, portal) and like the
  "Animated 3D Items" route of ItemsAdder. Wings, tails, hats and masks worn on the head slot animate fully on the
  player; armour layers (shirts/trousers/boots while worn) cannot animate — vanilla renders entity textures frame 0
  only — but their icon and hand model keep the animation.
- The inventory/menu icon of an animated piece IS the flipbook: it cycles all frames in the item browser, in
  inventories and in hand. Static pieces keep a rendered picture as their icon.
- Emotes ship as player animations (ItemsAdder export) and animate the whole skeleton. ItemsAdder is the only one of
  the five plugins with a player-animation system; Oraxen, Nexo, HMCCosmetics (deprecated) and CraftEngine have none.
- Nothing here replaces an in-game check: join with a real client and look at each piece once.

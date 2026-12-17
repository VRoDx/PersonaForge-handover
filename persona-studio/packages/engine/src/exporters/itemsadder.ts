import { buildEmoteFile } from '../animation/itemsadderEmote.js';
import { modelPathFor } from '../convert/pipeline.js';
import {
  COMMON_NOTES, baseReport, itemModel, json, writeIcon, writeModelAndTextures, yamlDump,
  type Exporter, type PluginProfile,
} from './common.js';

export const ITEMSADDER: PluginProfile = {
  id: 'itemsadder', name: 'ItemsAdder', versions: ['4.0.18'], minMc: '1.21.4', evidence: 'jar_verified',
  evidenceNotes: 'Config keys (resource.model_path, resource.generate, behaviours.hat, emotes.<key>.id, equipments.<key>.type/layer_1/layer_2, equipment.id, slot_attribute_modifiers) and the .player_animations format were checked in the supplied ItemsAdder 4.0.18 JAR (classes and bundled internal/player/player.player_animations) and the public ItemsAdder wiki (adding-content/items/armors.md). The emote baker reproduces all 16 bundled animations of that file. Back pieces wear the head slot through behaviours.hat with the model translated behind the torso (the standard ItemsAdder backpack convention). Shirts, trousers and boots use the modern equipments system (equipments: + equipment.id), which ItemsAdder turns into 1.21.4+ equippable components automatically.',
};

/**
 * ItemsAdder 4.0.18: contents/<ns>/configs/*.yml + contents/<ns>/resourcepack/assets/<ns>/...
 * Head and back pieces use behaviours.hat (back pieces carry the back position in their display.head);
 * shirts/trousers/boots use the equipments armor system; emotes are a .player_animations file plus an emotes yml.
 */
export const exportItemsAdder: Exporter = (items, target) => {
  const files = new Map<string, Uint8Array | string>();
  const ns = target.namespace;
  const root = `ItemsAdder/contents/${ns}`;
  const assets = `${root}/resourcepack/assets`;
  const itemDefs: Record<string, unknown> = {};
  const emoteDefs: Record<string, unknown> = {};
  const equipments: Record<string, unknown> = {};
  const reports = items.map((c) => {
    const rep = baseReport(c);
    const name = c.cosmetic.metadata.displayName;
    if (c.wearMode === 'emote') {
      if (!c.emote) return rep;
      emoteDefs[c.emote.name] = { id: c.emote.name, enabled: true, can_player_move: false };
      rep.status = 'emote';
      rep.files.push(`${assets}/${ns}/models/entity/${ns}_emotes/.player_animations`, `${root}/configs/${ns}_emotes.yml`);
      return rep;
    }
    const m = itemModel(c);
    if (!m) { rep.status = 'unsupported'; return rep; }
    const modelPath = modelPathFor(ns, c.itemId);
    rep.files.push(...writeModelAndTextures(files, assets, modelPath, m.model, c.textures));
    const icon = writeIcon(files, assets, ns, c, rep.files);
    // With a picture: the 1.21.4+ `graphics` form (icon = inventory texture, model = everything else).
    const def: Record<string, unknown> = icon
      ? { name, material: 'PAPER', graphics: { icon: icon.texture.split(':')[1], model: modelPath.split(':')[1] } }
      : { display_name: name, resource: { material: 'PAPER', generate: false, model_path: modelPath.split(':')[1] } };
    if (c.wearMode === 'head_slot') { def.behaviours = { hat: true }; rep.status = 'wearable'; }
    else if (c.wearMode === 'limb_slot' && c.equipment) {
      // Modern armor system (wiki adding-content/items/armors.md): an equipments entry per piece plus an
      // armor material for the item, so ItemsAdder generates the 1.21.4+ equippable component itself.
      const slot = c.equipment.piece.slot;
      const mat = slot === 'chest' ? 'IRON_CHESTPLATE' : slot === 'legs' ? 'IRON_LEGGINGS' : 'IRON_BOOTS';
      equipments[c.itemId] = {
        type: 'armor',
        ...(c.equipment.piece.humanoid ? { layer_1: `armor/${c.itemId}/layer_1` } : {}),
        ...(c.equipment.piece.humanoidLeggings ? { layer_2: `armor/${c.itemId}/layer_2` } : {}),
      };
      if (c.equipment.piece.humanoid) {
        const p = `${root}/textures/armor/${c.itemId}/layer_1.png`;
        files.set(p, c.equipment.piece.humanoid); rep.files.push(p);
      }
      if (c.equipment.piece.humanoidLeggings) {
        const p = `${root}/textures/armor/${c.itemId}/layer_2.png`;
        files.set(p, c.equipment.piece.humanoidLeggings); rep.files.push(p);
      }
      def.material = mat;
      def.equipment = { id: `${ns}:${c.itemId}`, slot_attribute_modifiers: { armor: 0 } };
      rep.status = 'wearable';
    }
    else rep.status = 'display_only';
    itemDefs[c.itemId] = def;
    rep.files.push(`${root}/configs/${ns}_cosmetics.yml`);
    return rep;
  });
  if (Object.keys(itemDefs).length) files.set(`${root}/configs/${ns}_cosmetics.yml`, yamlDump({ info: { namespace: ns }, ...(Object.keys(equipments).length ? { equipments } : {}), items: itemDefs }));
  const emotes = items.filter((c) => c.emote).map((c) => c.emote!);
  if (emotes.length) {
    files.set(`${root}/configs/${ns}_emotes.yml`, yamlDump({ info: { namespace: ns }, emotes: emoteDefs }));
    files.set(`${assets}/${ns}/models/entity/${ns}_emotes/.player_animations`, json(buildEmoteFile(emotes)));
  }

  const instructions = `# ItemsAdder ${target.pluginVersion} — installation

1. Copy \`ItemsAdder/contents/${ns}/\` into \`plugins/ItemsAdder/contents/\`.
2. Run \`/iazip\` (new models and textures need a pack rebuild), then rejoin or accept the pack.
3. Get an item with \`/iaget ${ns}:<id>\`, for example \`/iaget ${ns}:${items.find((c) => c.wearMode === 'head_slot')?.itemId ?? items.find((c) => c.wearMode === 'limb_slot')?.itemId ?? '<id>'}\`.

### Head and back pieces
Items with \`behaviours.hat: true\` go on the head by right-clicking or by placing them in the helmet slot — this
includes **back pieces** (wings, backpacks): their model is translated behind the torso through \`display.head\`, so
they hug the back and lean with the body while sneaking, like ItemsAdder backpacks.

### Shirts, trousers and boots
Limb pieces use the modern **equipments** system: each piece has an \`equipments:\` entry with its armour layer
textures and an armor material (\`equipment.id\`), so ItemsAdder builds the 1.21.4+ \`equippable\` component and the
armour layers at \`/iazip\` time. The shirt equips on the chest, the trousers on the legs and the boots on the feet —
right-click or the armour slots, and they lean and walk with the player. A shirt and a hat can be worn at the same
time. Armour layers cannot animate (vanilla limit), so animated limb pieces show frame 0 while worn.
${emotes.length ? `
### Emotes
\`${ns}_emotes.yml\` registers ${emotes.length} emote(s); the keyframes live in
\`resourcepack/assets/${ns}/models/entity/${ns}_emotes/.player_animations\` (a hidden file: keep the leading dot).
\`config.yml\` must have \`entities.custom_entities.enabled: true\`, \`entities.custom_entities.emotes.enabled: true\`
and, for 1.21.4+ clients, \`emotes.1_21_4_plus_modern_method: true\` (the 4.0.18 default).
Play one with \`/iaemote <emote>\` (\`${emotes.map((e) => e.name).join('`, `')}\`). Permission: \`ia.user.iaemote.use.<emote>\`.
A plain \`/iareload\` is enough after changing emotes only.
` : ''}${COMMON_NOTES(target)}`;
  return { files, reports, diagnostics: [], instructions };
};

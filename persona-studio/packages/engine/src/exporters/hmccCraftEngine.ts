import { modelPathFor } from '../convert/pipeline.js';
import {
  COMMON_NOTES, armorSlotLower, baseReport, hmccFiles, iconItemDefinition, itemModel, json, mm, packMcmeta, writeIcon, writeModelAndTextures, yamlDump,
  type Exporter, type HmccEntry, type PluginProfile,
} from './common.js';

export const HMCCOSMETICS: PluginProfile = {
  id: 'hmccosmetics', name: 'HMCCosmetics', versions: ['2.9.3', '2.9.2'], minMc: '1.21.4', evidence: 'source_verified',
  evidenceNotes: 'Cosmetic keys (slot, permission, item), HibiscusCommons item keys (material, model-id, name, amount), the menu schema were checked against the HMCCosmetics source (branch remapped, commit 4bfdc52, 2.9.3) and HibiscusCommons 0.9.4. HELMET cosmetics render through the vanilla head-slot item layer; back pieces are exported as HELMET cosmetics with the back position baked into display.head, so they lean with the body while sneaking. Emotes were removed from HMCCosmetics and are not exported.',
};

export const CRAFTENGINE: PluginProfile = {
  id: 'craftengine', name: 'CraftEngine', versions: ['26.9.2', '26.9'], minMc: '1.21.4', evidence: 'source_verified',
  evidenceNotes: 'Pack layout (resources/<pack>/pack.yml, configuration/, resourcepack/assets), item keys (material, model.path, data.item-name, data.equippable.slot/asset_id), the equipments: component definitions (type: component, humanoid/humanoid_leggings layer paths with the entity/equipment/<layer>/ prefix stripped) and equipment texture locations were checked against the CraftEngine source (commit b3079c5, 26.9.2) and the equipment wiki page. CraftEngine has no separate back attachment; back pieces use data.equippable.slot head with the back position baked into display.head. Shirts, trousers and boots use equipments: + data.equippable with asset_id. Emotes are not supported.',
};

/** Standalone HMCCosmetics: vanilla PAPER items with an item_model (model-id) plus a plain resource pack. */
export const exportHmcc: Exporter = (items, target) => {
  const files = new Map<string, Uint8Array | string>();
  const ns = target.namespace;
  const entries: HmccEntry[] = [];
  const reports = items.map((c) => {
    const rep = baseReport(c);
    if (c.wearMode === 'emote') {
      rep.status = 'unsupported';
      rep.diagnostics.push({ level: 'warning', code: 'hmcc.emote_deprecated', message: 'HMCCosmetics removed its emote cosmetics (they stopped working after 1.20.2); export emotes with ItemsAdder' });
      return rep;
    }
    if (!c.wearable || c.wearMode !== 'head_slot') {
      rep.status = 'unsupported';
      if (c.wearMode === 'limb_slot') {
        rep.diagnostics.push({
          level: 'warning', code: 'hmcc.slot_unsupported',
          message: 'Shirts, trousers and boots cannot be custom-armour on HMCCosmetics: its item builder (HibiscusCommons ItemSerializer) has no equippable component support, so the worn layer would be invisible. Export them with ItemsAdder, Oraxen, Nexo or CraftEngine.',
        });
      } else if (itemModel(c)) {
        rep.diagnostics.push({ level: 'warning', code: 'hmcc.slot_unsupported', message: 'HMCCosmetics shows 3D models on the head slot only (HELMET); this piece follows other body parts and is not exported for this plugin' });
      }
      return rep;
    }
    const modelPath = modelPathFor(ns, c.itemId);
    rep.files.push(...writeModelAndTextures(files, 'resourcepack/assets', modelPath, c.wearable.model, c.textures));
    // item_model "<ns>:<ns>/<id>" resolves to assets/<ns>/items/<ns>/<id>.json
    const def = `resourcepack/assets/${ns}/items/${ns}/${c.itemId}.json`;
    const icon = writeIcon(files, 'resourcepack/assets', ns, c, rep.files);
    files.set(def, json(icon ? iconItemDefinition(modelPath, icon.model) : { model: { type: 'minecraft:model', model: modelPath } }));
    rep.files.push(def);
    entries.push({ id: `${ns}_${c.itemId}`, name: c.cosmetic.metadata.displayName, slot: 'HELMET', item: { material: 'PAPER', 'model-id': `${ns}:${ns}/${c.itemId}` } });
    rep.status = 'wearable';
    return rep;
  });
  const hm = hmccFiles(files, ns, entries, 'Persona Cosmetics');
  for (const r of reports) if (r.status === 'wearable') r.files.push(...hm);
  if (entries.length) files.set('resourcepack/pack.mcmeta', packMcmeta(target.mcVersion, 'Persona Studio cosmetics for HMCCosmetics'));
  const instructions = `# HMCCosmetics ${target.pluginVersion} — installation (standalone)

HMCCosmetics does not ship or send resource packs, so this package has two parts.

1. **Resource pack**: zip the *contents* of \`resourcepack/\` (so that \`pack.mcmeta\` is at the top of the zip) and serve
   it as your server resource pack, or merge its \`assets/${ns}/\` folder into the pack you already send.
2. **Configs**: copy \`HMCCosmetics/cosmetics/${ns}.yml\` and \`HMCCosmetics/menus/${ns}*.yml\` into \`plugins/HMCCosmetics/\`.
3. Run \`/cosmetic reload\`.

Items are vanilla PAPER with \`model-id: ${ns}:${ns}/<id>\` (the 1.21.4+ item_model component), so no item plugin is
needed. HibiscusCommons is required by HMCCosmetics itself.

- Menu: \`/cosmetic menu ${ns}\`. Direct: \`/cosmetic apply ${ns}_<id> [player]\`.
- Permissions: each cosmetic has \`hmccosmetics.cosmetic.${ns}_<id>\`. HMCCosmetics registers these as **OP-only** by
  default: grant \`hmccosmetics.cosmetic.*\` (LuckPerms: \`/lp group default permission set hmccosmetics.cosmetic.* true\`)
  or delete the \`permission:\` lines to make them free.
- HELMET cosmetics are drawn by the client in the head slot. Back pieces (wings, backpacks) are exported as HELMET
  cosmetics whose model is translated behind the torso through \`display.head\`: they hug the back and lean with the
  body while sneaking. The head slot carries one item at a time, so a back piece and a hat cannot be worn together.
- No \`firstperson-item\` is set: the wearer sees the normal third-person model. A first-person variant needs its own
  lowered model, which persona files do not provide.

### Not exported for HMCCosmetics
Shirts, trousers and boots (HMCCosmetics' item builder cannot set the equippable component a custom armour layer
needs — export them with ItemsAdder, Oraxen, Nexo or CraftEngine) and emotes.
${COMMON_NOTES(target)}`;
  return { files, reports, diagnostics: [], instructions };
};

export const exportCraftEngine: Exporter = (items, target) => {
  const files = new Map<string, Uint8Array | string>();
  const ns = target.namespace;
  const root = `CraftEngine/resources/${ns}`;
  let any = false;
  const equipments: Record<string, unknown> = {};
  const reports = items.map((c) => {
    const rep = baseReport(c);
    if (c.wearMode === 'emote') {
      rep.status = 'unsupported';
      rep.diagnostics.push({ level: 'warning', code: 'craftengine.no_emotes', message: 'CraftEngine has no player animation system; export emotes with ItemsAdder' });
      return rep;
    }
    const m = itemModel(c);
    if (!m) { rep.status = 'unsupported'; return rep; }
    any = true;
    const modelPath = modelPathFor(ns, c.itemId);
    rep.files.push(...writeModelAndTextures(files, `${root}/resourcepack/assets`, modelPath, m.model, c.textures));
    const name = c.cosmetic.metadata.displayName;
    // Display names are a `data` processor in CraftEngine; a top-level item-name is ignored.
    const data: Record<string, unknown> = { 'item-name': `<!i><white>${mm(name)}` };
    if (c.wearMode === 'head_slot') {
      data.equippable = { slot: 'head' };
      rep.status = 'wearable';
    } else if (c.wearMode === 'limb_slot' && c.equipment) {
      // Component-based equipment (wiki configuration/equipment): the equipments definition maps the layer
      // types to textures (CE strips the entity/equipment/<layer>/ prefix when writing the asset json), and
      // data.equippable points the item at it with the matching slot.
      const slot = armorSlotLower(c.equipment.piece.slot);
      if (c.equipment.piece.humanoid) {
        const p = `${root}/resourcepack/assets/${ns}/textures/entity/equipment/humanoid/${c.itemId}.png`;
        files.set(p, c.equipment.piece.humanoid); rep.files.push(p);
        equipments[`${ns}:${c.itemId}`] = { type: 'component', humanoid: `${ns}:entity/equipment/humanoid/${c.itemId}` };
      }
      if (c.equipment.piece.humanoidLeggings) {
        const p = `${root}/resourcepack/assets/${ns}/textures/entity/equipment/humanoid_leggings/${c.itemId}.png`;
        files.set(p, c.equipment.piece.humanoidLeggings); rep.files.push(p);
        const eq = (equipments[`${ns}:${c.itemId}`] ??= { type: 'component' }) as Record<string, unknown>;
        eq.humanoid_leggings = `${ns}:entity/equipment/humanoid_leggings/${c.itemId}`;
      }
      data.equippable = { slot, asset_id: `${ns}:${c.itemId}` };
      rep.status = 'wearable';
    } else {
      rep.status = 'display_only';
    }
    const cp = `${root}/configuration/${ns}/${c.itemId}.yml`;
    const icon = writeIcon(files, `${root}/resourcepack/assets`, ns, c, rep.files);
    const model3d = { type: 'minecraft:model', path: modelPath };
    const model = icon
      ? { type: 'minecraft:select', property: 'minecraft:display_context', cases: [{ when: ['gui'], model: { type: 'minecraft:model', path: icon.model } }], fallback: model3d }
      : model3d;
    files.set(cp, yamlDump({ ...(Object.keys(equipments).some((k) => k === `${ns}:${c.itemId}`) ? { equipments: { [`${ns}:${c.itemId}`]: equipments[`${ns}:${c.itemId}`] } } : {}), items: { [`${ns}:${c.itemId}`]: { material: 'paper', model, data } } }));
    rep.files.push(cp);
    return rep;
  });
  if (any) files.set(`${root}/pack.yml`, yamlDump({ author: 'Persona Studio', description: 'Converted Minecraft persona cosmetics', version: '1.0', namespace: ns, enable: true }));
  const instructions = `# CraftEngine ${target.pluginVersion} — installation

1. Copy \`CraftEngine/resources/${ns}/\` into \`plugins/CraftEngine/resources/\`.
2. Run \`/ce reload all\`; CraftEngine loads the items, rebuilds its resource pack and sends it.
3. Get an item with \`/ce item get ${ns}:<id>\`.

### Head and back pieces
\`data.equippable.slot: head\` with no \`asset-id\` turns off the armor renderer, so the client draws the 3D item model
on the head. This includes **back pieces** (wings, backpacks): their model is translated behind the torso through
\`display.head\`, so they hug the back and lean with the body while sneaking. Needs a 1.21.2+ server (this export
targets 1.21.4+).

### Shirts, trousers and boots
Limb pieces use CraftEngine's component-based equipment: each item config defines an \`equipments:\` entry (the baked
armour sheets under \`resourcepack/assets/${ns}/textures/entity/equipment/\`) and \`data.equippable\` with the matching
slot and \`asset_id\`. The shirt equips on the chest, the trousers on the legs and the boots on the feet, and they lean
and walk with the player. A shirt and a hat can be worn together. Armour layers cannot animate (vanilla limit), so
animated limb pieces show frame 0 while worn.

### Not supported by CraftEngine
Player emotes (export those with ItemsAdder).
${COMMON_NOTES(target)}`;
  return { files, reports, diagnostics: [], instructions };
};

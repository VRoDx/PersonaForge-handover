import type { JavaModel } from '../convert/javaModel.js';
import { modelPathFor } from '../convert/pipeline.js';
import {
  COMMON_NOTES, armorSlotComponent, baseReport, compareVersions, iconItemDefinition, itemModel, json, mm, writeIcon, writeModelAndTextures, yamlDump,
  type Exporter, type PluginProfile,
} from './common.js';

export const ORAXEN: PluginProfile = {
  id: 'oraxen', name: 'Oraxen', versions: ['1.220.1'], minMc: '1.21.4', evidence: 'source_verified',
  evidenceNotes: 'Item keys (itemname, material, pack.model, components.equippable.slot/model), the pack/models and pack/textures shortcut folders, the armor texture convention (pack/textures/armor/<prefix>_armor_layer_1|2.png generating assets/oraxen/equipment/<prefix>.json, utils/customarmor/ComponentArmorModels.java) and the backpack_cosmetic mechanic were checked against the public Oraxen source (v1.220.1, commit 083a6db) and the component-armor tutorial (docs.oraxen.com/usage/tutorials/h2k8m). Not run on a server: Oraxen needs a purchased licence.',
};

export const NEXO: PluginProfile = {
  id: 'nexo', name: 'Nexo', versions: ['1.8', '1.30'], minMc: '1.21.4', evidence: 'jar_verified',
  evidenceNotes: 'Checked against the supplied Nexo 1.8 JAR (decompiled ItemParser, NexoMeta, ComponentParser, PackValidator): capitalised Pack/Components sections, Pack.model as <namespace>:<path>, Components.equippable.slot for head wear, CustomArmor (id/layer1/layer2 generating assets/<ns>/equipment/<id>.json and the asset_id), files under plugins/Nexo/pack/assets. The export uses only keys that both 1.8 and the current 1.30 documentation accept and leaves item_model/CustomModelData assignment to Nexo. Nexo has no back attachment or emotes; back pieces wear the head slot through Components.equippable (model translated behind the torso). Shirts, trousers and boots use CustomArmor + Components.equippable slots.',
};

/** Oraxen resolves pack/models and pack/textures into assets/minecraft, so references carry no namespace. */
function oraxenModel(model: JavaModel): JavaModel {
  const strip = (p: string) => p.replace(/^[a-z0-9_.-]+:item\//, '');
  return { ...model, textures: Object.fromEntries(Object.entries(model.textures).map(([k, v]) => [k, strip(v)])) };
}

export const exportOraxen: Exporter = (items, target) => {
  const files = new Map<string, Uint8Array | string>();
  const ns = target.namespace;
  // ONE shared items file: Oraxen's item browser groups entries by their config file, so a file per
  // item puts every persona on its own page. A single <ns>_cosmetics.yml keeps them on one page.
  const defs: Record<string, unknown> = {};
  const reports = items.map((c) => {
    const rep = baseReport(c);
    if (c.wearMode === 'emote') {
      rep.status = 'unsupported';
      rep.diagnostics.push({ level: 'warning', code: 'oraxen.no_emotes', message: 'Oraxen has no player animation system; export emotes with ItemsAdder' });
      return rep;
    }
    const m = itemModel(c);
    if (!m) { rep.status = 'unsupported'; return rep; }
    const id = `${ns}_${c.itemId}`;
    const rel = `${ns}/${c.itemId}`;
    const mp = `Oraxen/pack/models/${rel}.json`;
    files.set(mp, json(oraxenModel(m.model)));
    rep.files.push(mp);
    for (const t of c.textures) {
      const p = `Oraxen/pack/textures/${t.path.split(':')[1].replace(/^item\//, '')}.png`;
      files.set(p, t.png); rep.files.push(p);
      if (t.mcmeta) { files.set(`${p}.mcmeta`, json(t.mcmeta)); rep.files.push(`${p}.mcmeta`); }
    }
    const pack: Record<string, unknown> = { model: rel };
    const animTex = c.flatIcon === false ? undefined : c.textures.find((t) => t.mcmeta);
    if (animTex) {
      // Animated pieces: the GUI picture is the flipbook texture itself (item/generated cycles frames
      // through the .png.mcmeta that ships beside it), so menus and inventories animate too.
      const ip = `Oraxen/pack/models/${rel}_icon.json`;
      const texRef = animTex.path.split(':')[1].replace(/^item\//, '');
      files.set(ip, json({ parent: 'minecraft:item/generated', textures: { layer0: texRef } }));
      rep.files.push(ip);
      pack.gui_model = `${rel}_icon`;
    } else if (c.iconPng) {
      // pack.gui_model makes Oraxen wrap the item definition in a display_context select (gui → this model).
      const tp = `Oraxen/pack/textures/${rel}/_icon.png`, ip = `Oraxen/pack/models/${rel}_icon.json`;
      files.set(tp, c.iconPng);
      files.set(ip, json({ parent: 'minecraft:item/generated', textures: { layer0: `${rel}/_icon` } }));
      rep.files.push(tp, ip);
      pack.gui_model = `${rel}_icon`;
    }
    const def: Record<string, unknown> = {
      itemname: `<white>${mm(c.cosmetic.metadata.displayName)}`, material: 'PAPER', unstackable: true, pack,
    };
    if (c.wearMode === 'head_slot') {
      // No equipment model: the client then renders the item model on the head instead of an armor layer.
      // Back pieces (wings, backpacks) also wear the head slot: their display.head translation places the
      // model behind the torso, so they lean with the body while sneaking (Oraxen's backpack_cosmetic armor
      // stand stays rigid on sneak and hides the piece from the front).
      def.components = { max_stack_size: 1, equippable: { slot: 'HEAD' } };
      rep.status = 'wearable';
    } else if (c.wearMode === 'limb_slot' && c.equipment) {
      // Component armor (docs tutorial h2k8m): textures named <prefix>_armor_layer_1|2.png under
      // pack/textures/armor/ make Oraxen generate assets/oraxen/equipment/<prefix>.json; the equippable
      // component then renders the baked layer on the chest / legs / feet slot.
      const slot = armorSlotComponent(c.equipment.piece.slot);
      if (c.equipment.piece.humanoid) {
        const p = `Oraxen/pack/textures/armor/${c.itemId}_armor_layer_1.png`;
        files.set(p, c.equipment.piece.humanoid); rep.files.push(p);
      }
      if (c.equipment.piece.humanoidLeggings) {
        const p = `Oraxen/pack/textures/armor/${c.itemId}_armor_layer_2.png`;
        files.set(p, c.equipment.piece.humanoidLeggings); rep.files.push(p);
      }
      def.components = { max_stack_size: 1, equippable: { slot, model: `oraxen:${c.itemId}` } };
      rep.status = 'wearable';
    } else rep.status = 'display_only';
    defs[id] = def;
    rep.files.push(`Oraxen/items/${ns}_cosmetics.yml`);
    return rep;
  });
  if (Object.keys(defs).length) files.set(`Oraxen/items/${ns}_cosmetics.yml`, yamlDump(defs));
  const instructions = `# Oraxen ${target.pluginVersion} — installation

1. In \`plugins/Oraxen/settings.yml\` set \`CustomArmor.type: COMPONENT\` under the \`CustomArmor\` section — Oraxen
   only generates the equipment assets (\`assets/oraxen/equipment/<id>.json\`) in this mode; without it the worn
   shirts / trousers / boots render wrong or not at all. If the section does not exist yet, add:
   \`CustomArmor: { type: COMPONENT }\`.
2. Copy \`Oraxen/items/\` and \`Oraxen/pack/\` into \`plugins/Oraxen/\` (merge with the existing folders). All
   personas live in the single \`items/${ns}_cosmetics.yml\`, so the item browser shows them on one page.
3. Run \`/oraxen reload all\`; Oraxen rebuilds and re-sends its resource pack.
4. Get an item with \`/oraxen give <player> ${ns}_<id>\`, or open \`/oraxen inventory\`.

### Head pieces
\`components.equippable.slot: HEAD\` without an equipment model makes the client draw the 3D item model on the head.
Equip by right-click or through the helmet slot. Requires a 1.21.2+ server (this export targets 1.21.4+).

### Back pieces
Back pieces (wings, backpacks) also use \`components.equippable.slot: HEAD\` with the model translated behind the
torso through \`display.head\` — they lean with the body while sneaking. Equip by right-click or the helmet slot.

### Shirts, trousers and boots
Limb pieces use Oraxen's component armor: the baked armour sheets ship as
\`pack/textures/armor/<id>_armor_layer_1.png\` (chest / feet) and \`_armor_layer_2.png\` (legs), Oraxen generates the
equipment asset from them, and \`components.equippable\` renders it on the matching armour slot — shirt on the chest,
trousers on the legs, boots on the feet, worn by right-click or the armour slots and leaning with the player. A shirt
and a hat can be worn together. Armour layers cannot animate (vanilla limit), so animated limb pieces show frame 0
while worn.

### Not supported by Oraxen
Player emotes. Export those with ItemsAdder.
${COMMON_NOTES(target)}`;
  return { files, reports, diagnostics: [], instructions };
};

export const exportNexo: Exporter = (items, target) => {
  const files = new Map<string, Uint8Array | string>();
  const ns = target.namespace;
  const defs: Record<string, unknown> = {};
  const legacy = compareVersions(target.pluginVersion, '1.9') < 0;
  const reports = items.map((c) => {
    const rep = baseReport(c);
    if (c.wearMode === 'emote') {
      rep.status = 'unsupported';
      rep.diagnostics.push({ level: 'warning', code: 'nexo.no_emotes', message: 'Nexo has no player animation system (its "emotes" are chat glyphs); export emotes with ItemsAdder' });
      return rep;
    }
    const m = itemModel(c);
    if (!m) { rep.status = 'unsupported'; return rep; }
    const id = `${ns}_${c.itemId}`;
    const modelPath = modelPathFor(ns, c.itemId);
    rep.files.push(...writeModelAndTextures(files, 'Nexo/pack/assets', modelPath, m.model, c.textures));
    const name = c.cosmetic.metadata.displayName;
    const def: Record<string, unknown> = { itemname: `<white>${mm(name)}`, material: 'PAPER', Pack: { model: modelPath } };
    const components: Record<string, unknown> = { max_stack_size: 1 };
    const icon = writeIcon(files, 'Nexo/pack/assets', ns, c, rep.files);
    if (icon) {
      // Own item definition (picture in GUIs, 3D model elsewhere), selected through the item_model component.
      const dp = `Nexo/pack/assets/${ns}/items/${c.itemId}.json`;
      files.set(dp, json(iconItemDefinition(modelPath, icon.model)));
      rep.files.push(dp);
      components.item_model = `${ns}:${c.itemId}`;
    }
    def.Components = components;
    if (c.wearMode === 'head_slot') {
      components.equippable = { slot: 'HEAD' };
      rep.status = 'wearable';
    } else if (c.wearMode === 'limb_slot' && c.equipment) {
      // CustomArmor generates the equipment asset (assets/nexo/equipment/<id>.json) from the layer textures
      // and Nexo sets Equippable.asset_id itself; the slot is set manually because the item is PAPER.
      const slot = armorSlotComponent(c.equipment.piece.slot);
      const customArmor: Record<string, unknown> = { id: c.itemId };
      if (c.equipment.piece.humanoid) {
        const p = `Nexo/pack/assets/${ns}/textures/item/${ns}/${c.itemId}_armor_layer_1.png`;
        files.set(p, c.equipment.piece.humanoid); rep.files.push(p);
        customArmor.layer1 = `${ns}:item/${ns}/${c.itemId}_armor_layer_1`;
      }
      if (c.equipment.piece.humanoidLeggings) {
        const p = `Nexo/pack/assets/${ns}/textures/item/${ns}/${c.itemId}_armor_layer_2.png`;
        files.set(p, c.equipment.piece.humanoidLeggings); rep.files.push(p);
        customArmor.layer2 = `${ns}:item/${ns}/${c.itemId}_armor_layer_2`;
      }
      def.CustomArmor = customArmor;
      components.equippable = { slot };
      rep.status = 'wearable';
    } else rep.status = 'display_only';
    defs[id] = def;
    rep.files.push(`Nexo/items/${ns}_cosmetics.yml`);
    return rep;
  });
  if (Object.keys(defs).length) files.set(`Nexo/items/${ns}_cosmetics.yml`, yamlDump(defs));
  const instructions = `# Nexo ${target.pluginVersion} — installation

1. Copy \`Nexo/items/${ns}_cosmetics.yml\` into \`plugins/Nexo/items/\` and \`Nexo/pack/assets/${ns}/\` into \`plugins/Nexo/pack/assets/\`.
2. Run \`/nexo reload all\`; Nexo regenerates and re-sends its resource pack.
3. Get an item with \`/nexo give ${ns}_<id> [amount] [player]\`.

Nexo's default pack delivery (\`Pack.server.type: POLYMATH\` in \`settings.yml\`) uploads the generated resource pack to
Nexo's public host. Switch to \`SELFHOST\` (or \`NONE\`) first if these assets must stay on your own machines.

### How the models are bound
Each item points at its own model with \`Pack.model: ${ns}:item/${ns}/<id>\`.${target.flatIcon === false ? ` Nexo assigns the CustomModelData (or, on
newer versions with \`Pack.generation.prefer_item_models: true\`, the item_model) itself, so no ids are hard-coded.` : ` Each item also sets
\`Components.item_model: ${ns}:<id>\`, which selects the item definition shipped in \`pack/assets/${ns}/items/<id>.json\`:
the rendered picture in inventories, the 3D model everywhere else.`}
${legacy ? 'Nexo 1.8 validates packs on load: animated sheets ship with their `.png.mcmeta`, which exempts them from the 512 px texture limit.\n' : ''}
### Head pieces
\`Components.equippable.slot: HEAD\` with no equipment model makes the client draw the 3D item model on the head.

### Back pieces
Back pieces (wings, backpacks) also set \`Components.equippable.slot: HEAD\` with the model translated behind the
torso through \`display.head\` — they lean with the body while sneaking.

### Shirts, trousers and boots
Limb pieces use \`CustomArmor\`: the baked armour sheets ship as \`<id>_armor_layer_1.png\` (chest / feet) and
\`_armor_layer_2.png\` (legs), Nexo generates the equipment asset and fills \`asset_id\` itself, and
\`Components.equippable.slot\` puts the layer on the matching armour slot — shirt on the chest, trousers on the legs,
boots on the feet. A shirt and a hat can be worn together. Armour layers cannot animate (vanilla limit), so animated
limb pieces show frame 0 while worn.

### Not supported by Nexo
Player emotes (export those with ItemsAdder).
${COMMON_NOTES(target)}`;
  return { files, reports, diagnostics: [], instructions };
};

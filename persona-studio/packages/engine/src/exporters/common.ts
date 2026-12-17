import * as yaml from 'js-yaml';
import type { Diagnostic } from '../ir/types.js';
import type { ConvertedCosmetic, PackTexture } from '../convert/pipeline.js';
import { rotationModeFor, type JavaModel } from '../convert/javaModel.js';
import type { EquipmentSlot } from '../convert/equipment.js';

const ROTATION_NOTE = {
  legacy_22_5: 'cube rotations use single-axis 22.5° steps, which every 1.21.4+ client reads',
  single_axis_free: 'cube rotations use free single-axis angles: clients older than 1.21.6 will not load these models, so export for 1.21.4 if you allow them',
  multi_axis: 'cube rotations use multi-axis angles: clients older than 1.21.11 will not load these models, so export for the oldest client version you allow',
} as const;

export type PluginId = 'itemsadder' | 'oraxen' | 'hmccosmetics' | 'nexo' | 'craftengine';

export type Evidence = 'jar_verified' | 'source_verified' | 'docs_only';

export interface PluginProfile {
  id: PluginId;
  name: string;
  /** Plugin versions this exporter's formats were checked against. */
  versions: string[];
  minMc: string;
  evidence: Evidence;
  evidenceNotes: string;
}

export interface ExportTarget {
  plugin: PluginId;
  pluginVersion: string;
  mcVersion: string;
  namespace: string;
  /** Show a rendered picture of the model as the inventory icon (default true); the 3D model is still used when worn. */
  flatIcon?: boolean;
}

export interface CosmeticExportReport {
  id: string;
  name: string;
  sourceZip: string;
  category: string;
  wearMode: string;
  status: 'wearable' | 'wearable_with_dependency' | 'display_only' | 'emote' | 'unsupported' | 'failed';
  dependencies: string[];
  files: string[];
  diagnostics: Diagnostic[];
}

export interface ExportResult {
  files: Map<string, Uint8Array | string>;
  reports: CosmeticExportReport[];
  diagnostics: Diagnostic[];
  instructions: string;
}

export type Exporter = (items: ConvertedCosmetic[], target: ExportTarget) => ExportResult;

export const yamlDump = (v: unknown) => yaml.dump(v, { lineWidth: 120, noRefs: true });
export const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.\-+]/).map((n) => parseInt(n, 10) || 0), pb = b.split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Writes a model plus its textures under an assets root (e.g. "pack/assets"). */
export function writeModelAndTextures(files: ExportResult['files'], assetsRoot: string, modelPath: string, model: JavaModel, textures: PackTexture[]): string[] {
  const written: string[] = [];
  const [ns, path] = modelPath.split(':');
  const mp = `${assetsRoot}/${ns}/models/${path}.json`;
  files.set(mp, json(model));
  written.push(mp);
  for (const t of textures) {
    const [tns, tpath] = t.path.split(':');
    const p = `${assetsRoot}/${tns}/textures/${tpath}.png`;
    files.set(p, t.png);
    written.push(p);
    if (t.mcmeta) { files.set(`${p}.mcmeta`, json(t.mcmeta)); written.push(`${p}.mcmeta`); }
  }
  return written;
}

export interface IconAssets {
  /** Namespaced texture path of the rendered picture, e.g. persona:item/persona/hat/_icon */
  texture: string;
  /** Namespaced path of the flat (item/generated) model showing that picture. */
  model: string;
}

export const iconTextureFor = (ns: string, itemId: string) => `${ns}:item/${ns}/${itemId}/_icon`;
export const iconModelFor = (ns: string, itemId: string) => `${ns}:item/${ns}/${itemId}_icon`;

/**
 * Writes the inventory picture and a flat item/generated model for it under an assets root.
 * Animated pieces (flipbook textures with a .png.mcmeta) use the flipbook itself as the icon texture,
 * so the picture in menus and inventories cycles frames instead of freezing on a rendered snapshot;
 * the flipbook texture and its mcmeta are the same files the 3D model already ships.
 * Returns undefined when the cosmetic has neither an animation nor a rendered picture.
 */
export function writeIcon(files: ExportResult['files'], assetsRoot: string, ns: string, c: ConvertedCosmetic, written: string[]): IconAssets | undefined {
  if (c.flatIcon === false) return undefined;
  const model = iconModelFor(ns, c.itemId);
  const anim = c.textures.find((t) => t.mcmeta);
  if (anim) {
    const texture = anim.path;
    const mp = `${assetsRoot}/${ns}/models/${model.split(':')[1]}.json`;
    files.set(mp, json({ parent: 'minecraft:item/generated', textures: { layer0: texture } }));
    written.push(mp);
    return { texture, model };
  }
  if (!c.iconPng) return undefined;
  const texture = iconTextureFor(ns, c.itemId);
  const tp = `${assetsRoot}/${ns}/textures/${texture.split(':')[1]}.png`;
  const mp = `${assetsRoot}/${ns}/models/${model.split(':')[1]}.json`;
  files.set(tp, c.iconPng);
  files.set(mp, json({ parent: 'minecraft:item/generated', textures: { layer0: texture } }));
  written.push(tp, mp);
  return { texture, model };
}

/** 1.21.4+ item definition: the picture in inventories, the 3D model everywhere else. */
export const iconItemDefinition = (model3d: string, iconModel: string) => ({
  model: {
    type: 'minecraft:select', property: 'minecraft:display_context',
    cases: [{ when: ['gui'], model: { type: 'minecraft:model', model: iconModel } }],
    fallback: { type: 'minecraft:model', model: model3d },
  },
});

/** The model a plugin item should show: the wearable one when there is one, else the display model. */
export const itemModel = (c: ConvertedCosmetic) => c.wearable ?? c.display;

export function baseReport(c: ConvertedCosmetic): CosmeticExportReport {
  return {
    id: c.itemId, name: c.cosmetic.metadata.displayName, sourceZip: c.cosmetic.sourceZip, category: c.cosmetic.classification.category,
    wearMode: c.wearMode, status: 'failed', dependencies: [], files: [], diagnostics: [...c.diagnostics],
  };
}

/** MiniMessage-safe display name. */
export const mm = (name: string) => name.replace(/</g, '\\<');

/** Resource pack format numbers by Minecraft version (minecraft.wiki/w/Pack_format). */
export function packFormat(mc: string): number {
  const table: Array<[string, number]> = [['1.21.4', 46], ['1.21.5', 55], ['1.21.6', 63], ['1.21.7', 64], ['1.21.9', 69], ['1.21.11', 75]];
  let f = 46;
  for (const [v, n] of table) if (compareVersions(mc, v) >= 0) f = n;
  return f;
}

export function packMcmeta(mc: string, description: string): string {
  const f = packFormat(mc);
  // Old clients read pack_format/supported_formats, 1.21.9+ read min_format/max_format; declare both.
  return json({ pack: { pack_format: f, supported_formats: { min_inclusive: f, max_inclusive: 999 }, min_format: f, max_format: 999, description } });
}

export const COMMON_NOTES = (target: ExportTarget) => `
### What is in this package

- \`_persona_studio/<id>/\` holds the editable Blockbench projects (\`<id>.bbmodel\` = the piece in player space,
  \`<id>.java.bbmodel\` = the exported Java item model with its display settings) and the inventory icon. These are
  for editing only; the server does not need them.
- \`_persona_studio/report.json\` lists every cosmetic, how it was exported and why.
${target.flatIcon === false ? '- Inventory icons are the 3D models themselves (flat icons were turned off for this export).' : '- Inventory icons are **rendered pictures** of each model (\`_icon.png\`, transparent background). The 3D model is stillwhat players see when the item is worn, held, dropped or placed in an item frame.'}
- Models target Minecraft **${target.mcVersion}** (${ROTATION_NOTE[rotationModeFor(target.mcVersion)]}).

### Back pieces (wings, backpacks, capes)

Back pieces are worn **on the head slot** with the model translated behind the torso — the same convention as
ItemsAdder backpacks and commercial wing packs. The piece hugs the back, **leans with the body while sneaking** and
turns with the head. Whatever the model extends past the body silhouette (wide wings, tall backpacks) is visible from
every side; the part sitting directly behind the torso is naturally covered by the body when viewed from the front.

### Shirts, trousers and boots (limb pieces)

Limb pieces are worn on their **own armour slots** (chest / legs / feet) through the 1.21.4+ \`minecraft:equippable\`
component with a baked **equipment layer** — the same flat armour medium vanilla armour uses. The garment is painted
onto the classic 64x32 armour sheet (torso, arms, legs), so the shirt sits on the chest, the trousers on the hips and
the boots on the feet, and they lean and walk with the player. Unlike wings, a shirt and a hat **can** be worn at the
same time. Two vanilla limits come with the armour medium: the layer is flat (deep 3D shapes are projected onto the
limb boxes; the 3D display model keeps them when the item is held), and armour layers cannot animate, so animated
limb pieces show frame 0 while worn (their icon and held model keep the animation).

### Full-body outfits (suits, dresses, hooded sets)

Bedrock personas ship a whole outfit as ONE piece, but Java renders 3D item models on the **head slot only** — worn
as-is, a suit would show nothing but its hood. Such pieces are therefore exported as the items Java can really wear:
\`<id>\` keeps the head part (hood / hat), \`<id>_top\` wears torso + arms on the **chest** armour slot and \`<id>_legs\`
wears the trousers on the **legs** slot. Equip all of them together for the complete outfit; each item's name names
its part ("— Top", "— Legs").

### Animated pieces

- Flipbook animations are carried as **animated textures**: the frame strip ships with a \`.png.mcmeta\` next to it and
  every model face reads its UVs inside one frame, exactly like vanilla animated textures (fire, portal) and like the
  "Animated 3D Items" route of ItemsAdder. Wings, tails, hats and masks worn on the head slot animate fully on the
  player; armour layers (shirts/trousers/boots while worn) cannot animate — vanilla renders entity textures frame 0
  only — but their icon and hand model keep the animation.
- The inventory/menu icon of an animated piece IS the flipbook: it cycles all frames in the item browser, in
  inventories and in hand. Static pieces keep a rendered picture as their icon.
- Emotes ship as player animations (ItemsAdder export) and animate the whole skeleton. ItemsAdder is the only one of
  the five plugins with a player-animation system; Oraxen, Nexo, HMCCosmetics (deprecated) and CraftEngine have none.
- Nothing here replaces an in-game check: join with a real client and look at each piece once.
`;

/** Component slot value for the vanilla equippable component. */
export const armorSlotComponent = (slot: EquipmentSlot) => (slot === 'chest' ? 'CHEST' : slot === 'legs' ? 'LEGS' : 'FEET');
/** Lower-case slot value used by CraftEngine / data-component configs. */
export const armorSlotLower = (slot: EquipmentSlot) => slot;

// ---------- HMCCosmetics configs (standalone export and companion for other item plugins) ----------

export interface HmccEntry { id: string; name: string; slot: 'HELMET' | 'BACKPACK'; item: Record<string, unknown> }
export function hmccFiles(files: ExportResult['files'], fileBase: string, entries: HmccEntry[], title: string): string[] {
  if (!entries.length) return [];
  const cosmetics: Record<string, unknown> = {};
  for (const e of entries) {
    cosmetics[e.id] = {
      slot: e.slot,
      permission: `hmccosmetics.cosmetic.${e.id}`,
      // 1.21.4+ shows custom names in italics unless reset.
      item: { ...e.item, name: `<!i><white>${mm(e.name)}`, amount: 1 },
    };
  }
  const written: string[] = [];
  const cp = `HMCCosmetics/cosmetics/${fileBase}.yml`;
  files.set(cp, yamlDump(cosmetics));
  written.push(cp);
  const PAGE = 45;
  for (let page = 0; page * PAGE < entries.length; page++) {
    const slice = entries.slice(page * PAGE, (page + 1) * PAGE);
    const items: Record<string, unknown> = {};
    slice.forEach((e, i) => { items[e.id] = { slots: [i], item: { material: `hmccosmetics:${e.id}` }, type: 'cosmetic', cosmetic: e.id }; });
    const mp = `HMCCosmetics/menus/${fileBase}${page ? `_${page + 1}` : ''}.yml`;
    files.set(mp, yamlDump({ title: `<black>${title}${page ? ` (${page + 1})` : ''}`, rows: Math.min(6, Math.max(1, Math.ceil(slice.length / 9))), items }));
    written.push(mp);
  }
  return written;
}



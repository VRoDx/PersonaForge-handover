import type { Diagnostic, FaceName, IrModel, IrTexture, PersonaCosmetic, Vec3 } from '../ir/types.js';
import { FACE_NAMES } from '../ir/types.js';
import { bakeIaEmote, type BakedEmote } from '../animation/itemsadderEmote.js';
import { bakeEquipment, resolveLimb, type EquipmentPiece } from './equipment.js';
import { geometryStats } from '../analysis/classify.js';
import { HEAD_BONES } from '../source/bedrockGeometry.js';
import { decodePng, encodePng } from '../source/png.js';
import { toVerticalStrip } from '../source/textures.js';
import { PLAYER_NECK_Y, buildJavaModel, type Anchor, type JavaModelResult } from './javaModel.js';

/*
 * Front-visibility fix for back pieces (verified against the real 1.21.11 client with in-game
 * probes): the client culls ROTATED degenerate (zero-thickness) planes that sweep more than
 * ~7 px behind the body plane from every front-facing camera below head height — wing fans
 * built as diagonal planes rotated ±45° vanish from the front even far outside the player's
 * silhouette, while unrotated panels and rotated panels WITH real thickness render fine.
 * Give every degenerate rotated cube a small real thickness along its thin axis: the slab
 * keeps the exact plane position, art and UVs, and its 1-2 px rim faces are invisible at
 * game scale. General rule — serves every wing / tail / cape / backpack fan automatically.
 */
export function thickenRotatedPlanes(model: IrModel, thickness = 2): number {
  let n = 0;
  for (const b of model.bones) for (const c of b.cubes) {
    const rot = c.rotation;
    if (!rot || !rot.some((v) => Math.abs(v) > 1e-6)) continue;
    for (const a of [0, 1, 2] as const) {
      if (c.to[a] - c.from[a] >= 0.05) continue;
      c.from[a] -= thickness / 2;
      c.to[a] += thickness / 2;
      const art = c.faces.east ?? c.faces.west ?? c.faces.north ?? c.faces.south ?? c.faces.up ?? c.faces.down;
      if (art) {
        for (const f of FACE_NAMES) {
          if (!c.faces[f]) c.faces[f] = { ...art, uv: [...art.uv] as [number, number, number, number] };
        }
      }
      n++;
      break; // a plane is degenerate on exactly one axis
    }
  }
  return n;
}

/*
 * Staircase decomposition of rotated fan planes (the general front-visibility fix for back
 * pieces): the real client culls zero-thickness planes rotated about Y once they sweep more
 * than ~7 px behind the body plane, from every front-facing camera below head height (measured
 * in game). Re-orienting or translating the fan cannot fix it — the fan's swept depth exceeds
 * the safe zone and a rigid move would poke it through the chest. Decompose each rotated thin
 * plane into UNROTATED stair panels instead: unrotated elements render at any depth (verified
 * in game), the panels tile the exact swept diagonal, and each carries its slice of the fin's
 * art, so the fan keeps its silhouette from every angle and becomes front-visible.
 */
export function decomposeRotatedFans(model: IrModel, maxStep = 2.5): number {
  let panels = 0;
  for (const b of model.bones) {
    const next: IrCube[] = [];
    for (const c of b.cubes) {
      const rot = c.rotation;
      const isPureY = rot && Math.abs(rot[0]) < 1e-6 && Math.abs(rot[2]) < 1e-6 && Math.abs(rot[1]) >= 15;
      const thinAxis = ((): 0 | 1 | 2 | null => {
        if (!isPureY) return null;
        // A Y-rotated fan plane is thin in x (degenerate planes or a few px of authored thickness)
        // and long along z — e.g. Six Seven Wings' 2 px digit layers, Ash Wings' 0 px tendrils.
        if (c.to[0] - c.from[0] <= 3 && c.to[2] - c.from[2] >= 8) return 0;
        if (c.to[2] - c.from[2] <= 3 && c.to[0] - c.from[0] >= 8) return 2;
        return null;
      })();
      if (thinAxis === null) { next.push(c); continue; }
      const ry = (rot[1] * Math.PI) / 180;
      const o = c.origin;
      const len = c.to[2] - c.from[2];
      const steps = Math.max(2, Math.min(12, Math.ceil((len * Math.abs(Math.sin(ry))) / maxStep)));
      const art = c.faces.east ?? c.faces.west ?? c.faces.north ?? c.faces.south ?? c.faces.up ?? c.faces.down;
      const px = c.from[0] === c.to[0] ? c.from[0] : (c.from[0] + c.to[0]) / 2;
      for (let i = 0; i < steps; i++) {
        const a0 = c.from[2] + (len * i) / steps, a1 = c.from[2] + (len * (i + 1)) / steps;
        // rotated sweep of this segment's two z-edges (the plane's thin-x offset is preserved)
        const pt = (z: number): [number, number] => {
          const dx = px - o[0], dz = z - o[2];
          return [o[0] + Math.cos(ry) * dx + Math.sin(ry) * dz, o[2] - Math.sin(ry) * dx + Math.cos(ry) * dz];
        };
        const [xa, za] = pt(a0), [xb, zb] = pt(a1);
        const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
        const z0 = Math.min(za, zb), z1 = Math.max(za, zb);
        const pad = Math.max(0.4, (x1 - x0) * 0.15);
        const face = (u0: number, u1: number): IrFace => ({ uv: [u0, art.uv[1], u1, art.uv[3]], texture: art.texture });
        // art slice: segment i (measured from the fin's hinge) takes the matching slice of the
        // fin's own uv rect, so the staircase tiles the art in sweep order.
        const f0 = art.uv[0], f1 = art.uv[2];
        const s0 = f0 + (f1 - f0) * (i / steps), s1 = f0 + (f1 - f0) * ((i + 1) / steps);
        next.push({
          id: `${c.id}#${i}`, name: `${c.name ?? 'fan'}_s${i}`,
          from: [x0 - pad, c.from[1], z0], to: [x1 + pad, c.to[1], z1],
          origin: [(x0 + x1) / 2, (c.from[1] + c.to[1]) / 2, (z0 + z1) / 2], rotation: [0, 0, 0], mirror: c.mirror, inflate: c.inflate ?? 0,
          faces: { north: face(s0, s1), south: face(s0, s1), east: face(s0, s1), west: face(s0, s1), up: face(s0, s1), down: face(s0, s1) },
        });
        panels++;
      }
    }
    b.cubes = next;
  }
  return panels;
}

export interface AttachmentOverride { offset?: Vec3; rotation?: Vec3; scale?: number }

export interface ConvertOptions {
  mcVersion: string;
  namespace: string;
  /** Ticks per animated-texture frame (persona files do not store a speed). */
  frameTime?: number;
  preferSlim?: boolean;
  overrides?: Record<string, AttachmentOverride>;
}

export interface PackTexture {
  /** Namespaced resource path without extension, e.g. persona:item/persona/hat/texture */
  path: string;
  png: Uint8Array;
  mcmeta?: { animation: { frametime: number; width?: number; height?: number } };
  source: IrTexture;
}

export type WearMode = 'head_slot' | 'limb_slot' | 'not_wearable' | 'emote';

export interface EquipmentBuild {
  piece: EquipmentPiece;
  /** Namespaced equipment asset id (files: assets/<ns>/equipment/<id>.json). */
  assetId: string;
}

export interface ConvertedCosmetic {
  cosmetic: PersonaCosmetic;
  itemId: string;
  wearMode: WearMode;
  /** Persona bones whose cubes cannot be worn in this mode. */
  unwornParts: string[];
  wearable?: JavaModelResult;
  display?: JavaModelResult;
  /** Flat armour layers for pieces worn on chest / legs / feet (1.21.4+ equipment assets). */
  equipment?: EquipmentBuild;
  textures: PackTexture[];
  diagnostics: Diagnostic[];
  emote?: BakedEmote;
  /** Rendered inventory picture (transparent PNG) shown instead of the 3D model in GUIs. */
  iconPng?: Uint8Array;
  /** False when the export was asked to keep the 3D model as the GUI icon (no icon model at all). */
  flatIcon?: boolean;
}

export const texturePathFor = (ns: string, itemId: string, t: IrTexture) => `${ns}:item/${ns}/${itemId}/${t.id}`;
export const modelPathFor = (ns: string, itemId: string) => `${ns}:item/${ns}/${itemId}`;

/*
 * Bedrock renders persona planes from both sides, and authors paint a UV rect per side. On wings and
 * capes the inner faces often point at regions that are empty on EVERY animation frame — the piece
 * then vanishes when viewed from the front (only the outer faces carry art). Java item models are
 * backface-culled exactly like that: an empty face is invisible. Copying the opposite face's rect into
 * a dead face keeps every authored pixel untouched and makes the piece read from any angle, in every
 * frame of the flipbook (both faces cycle the same sheet together).
 */
const deadFaceCache = new WeakMap<IrTexture, Map<string, boolean>>();
const deadFaceImages = new WeakMap<IrTexture, ReturnType<typeof decodePng>>();

function faceRegionIsEmpty(t: IrTexture, uv: [number, number, number, number]): boolean {
  let perTex = deadFaceCache.get(t);
  if (!perTex) { perTex = new Map(); deadFaceCache.set(t, perTex); }
  const key = uv.join(',');
  const hit = perTex.get(key);
  if (hit !== undefined) return hit;
  let img = deadFaceImages.get(t);
  if (!img) { img = decodePng(t.png); deadFaceImages.set(t, img); }
  const x0 = Math.max(0, Math.floor(Math.min(uv[0], uv[2]))), x1 = Math.min(img.width - 1, Math.ceil(Math.max(uv[0], uv[2])));
  const y0 = Math.max(0, Math.floor(Math.min(uv[1], uv[3]))), y1 = Math.min(img.height - 1, Math.ceil(Math.max(uv[1], uv[3])));
  let empty = true;
  scan: for (let f = 0; f < t.frameCount && empty; f++) {
    const fy = f * t.frameHeight;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (img.data[((fy + y) * img.width + x) * 4 + 3] > 0) { empty = false; break scan; }
    }
  }
  perTex.set(key, empty);
  return empty;
}

const OPPOSITE_FACE: Partial<Record<FaceName, FaceName>> = { north: 'south', south: 'north', east: 'west', west: 'east', up: 'down', down: 'up' };
/** Geometry axis index of each face's normal. */
const FACE_AXIS: Record<FaceName, 0 | 1 | 2> = { north: 2, south: 2, east: 0, west: 0, up: 1, down: 1 };

/**
 * Fills the dead side of planes so the piece reads from any angle:
 *  - a face whose UV region is empty on every frame gets its opposite face's rect (authored art wins);
 *  - a plane (thin cube) whose opposite face is missing entirely gets that face duplicated with the
 *    same rect — Bedrock persona wings often draw only the outer side of each membrane plate.
 * Chunky boxes keep the author's own culling.
 */
export function fillDeadFaces(model: IrModel, textures: IrTexture[]): number {
  const texById = new Map(textures.map((t) => [t.id, t]));
  let filled = 0;
  for (const b of model.bones) for (const c of b.cubes) {
    for (const f of FACE_NAMES) {
      const face = c.faces[f];
      if (!face) continue;
      const tex = texById.get(face.texture);
      if (!tex) continue;
      const oppName = OPPOSITE_FACE[f]!;
      const opp = c.faces[oppName];
      if (!opp) {
        // Duplicate the face on the missing side of a thin plane so it shows from both sides.
        const axis = FACE_AXIS[f];
        if (Math.abs(c.to[axis] - c.from[axis]) >= 2) continue;
        if (faceRegionIsEmpty(tex, face.uv)) continue;
        c.faces[oppName] = { ...face, uv: [...face.uv] as [number, number, number, number] };
        filled++;
        continue;
      }
      if (!faceRegionIsEmpty(tex, face.uv)) continue;
      if (opp.texture !== face.texture) continue;
      if (faceRegionIsEmpty(tex, opp.uv)) continue;
      c.faces[f] = { ...face, uv: [...opp.uv] as [number, number, number, number] };
      filled++;
    }
  }
  return filled;
}

/** The model used for conversion: the primary/slim pick with dead inner faces filled. */
export function preparedModel(cos: PersonaCosmetic, opts: ConvertOptions): IrModel | undefined {
  const model = cos.models.find((m) => m.identifier === (opts.preferSlim && cos.slimModelId ? cos.slimModelId : cos.primaryModelId));
  if (!model) return undefined;
  const clone = structuredClone(model);
  const filled = fillDeadFaces(clone, cos.textures);
  if (filled) clone.filledFaces = filled;
  // Front-visibility fix for back pieces (see decomposeRotatedFans / thickenRotatedPlanes):
  // rotated fan planes are rebuilt as unrotated stair panels so the real client renders them
  // from the front; any remaining rotated degenerate planes get a real 2 px thickness.
  if (cos.classification.category === 'back') {
    const panels = decomposeRotatedFans(clone);
    if (panels) clone.thickenedPlanes = panels;
    const thickened = thickenRotatedPlanes(clone);
    if (thickened) clone.thickenedPlanes = (clone.thickenedPlanes ?? 0) + thickened;
  }
  return clone;
}

function packTexture(ns: string, itemId: string, tex: IrTexture, frameTime?: number): PackTexture {
  let png = tex.png;
  let mcmeta: PackTexture['mcmeta'];
  if (tex.frameCount > 1) {
    if (tex.layout.kind !== 'vertical_strip') {
      // Minecraft reads animation frames top to bottom; restack other layouts.
      png = encodePng(toVerticalStrip(decodePng(tex.png), tex));
    }
    // Same shape as commercial packs ship (e.g. mcmeta with a bare frametime): the whole sheet cycles top to bottom.
    const ft = frameTime ?? tex.sourceFrameTime ?? 2;
    mcmeta = { animation: { frametime: ft, ...(tex.frameWidth !== tex.frameHeight ? { width: tex.frameWidth, height: tex.frameHeight } : {}) } };
  }
  return { path: texturePathFor(ns, itemId, tex), png, mcmeta, source: tex };
}

/** Converts one cosmetic into Java assets for a Minecraft version: wearable model, display model or emote. */
export function convertCosmetic(cos: PersonaCosmetic, opts: ConvertOptions): ConvertedCosmetic {
  const diagnostics: Diagnostic[] = [];
  const itemId = cos.id;
  const ov = opts.overrides?.[cos.id] ?? {};
  const model: IrModel | undefined = preparedModel(cos, opts);
  const out: ConvertedCosmetic = { cosmetic: cos, itemId, wearMode: 'not_wearable', unwornParts: [], textures: [], diagnostics };

  if (cos.classification.category === 'emote') {
    out.wearMode = 'emote';
    const anim = cos.animations[0];
    if (anim) {
      out.emote = bakeIaEmote(anim, itemId);
      for (const w of out.emote.warnings) diagnostics.push({ level: 'warning', code: 'emote.conversion', message: w });
      if (cos.animations.length > 1) diagnostics.push({ level: 'warning', code: 'emote.multiple', message: `Package has ${cos.animations.length} animations; the first one (${anim.name}) is the emote` });
    } else diagnostics.push({ level: 'error', code: 'animation.missing', message: 'Emote package has no readable animation' });
    return out;
  }
  if (!model) {
    diagnostics.push({ level: 'error', code: 'convert.no_model', message: 'No geometry available (original or reconstructed); nothing to convert into a Java model' });
    return out;
  }
  if (model.provenance === 'reconstructed' || model.bones.some((b) => b.provenance === 'reconstructed')) {
    diagnostics.push({ level: 'info', code: 'convert.reconstructed', message: 'Part of this model was reconstructed from texture layers, not converted from source geometry' });
  }

  const usedTex = new Set(model.bones.flatMap((b) => b.cubes.flatMap((c) => Object.values(c.faces).map((f) => f!.texture))));
  out.textures = cos.textures.filter((t) => usedTex.has(t.id)).map((t) => packTexture(opts.namespace, itemId, t, opts.frameTime));

  const base = { mcVersion: opts.mcVersion, textures: cos.textures, texturePath: (t: IrTexture) => texturePathFor(opts.namespace, itemId, t), pivot: cos.attachment.pivot };
  const user = { offset: ov.offset ?? cos.attachment.offset, rotation: ov.rotation ?? cos.attachment.rotation, scale: ov.scale ?? cos.attachment.scale };
  const cat = cos.classification.category;
  const boneParts = new Set(model.bones.filter((b) => b.cubes.length).map((b) => b.skeletonParent ?? b.name));

  if (cat === 'head' || cat === 'face' || (cat !== 'back' && [...boneParts].some((p) => HEAD_BONES.has(p)))) {
    const anchor: Anchor = { kind: 'player_head', neckY: PLAYER_NECK_Y, ...user };
    out.wearable = buildJavaModel(model, { ...base, pivot: [0, PLAYER_NECK_Y, 0], anchor, includeBone: (_n, sp) => !sp || HEAD_BONES.has(sp) });
    out.wearMode = 'head_slot';
    out.unwornParts = [...boneParts].filter((p) => !HEAD_BONES.has(p));
    if (out.wearable.stats.elements === 0) {
      // Classified as head by metadata but nothing actually hangs off the head bone: wear everything rigidly.
      out.wearable = buildJavaModel(model, { ...base, pivot: [0, PLAYER_NECK_Y, 0], anchor });
      out.unwornParts = [];
    }
    if (out.unwornParts.length) {
      diagnostics.push({ level: 'warning', code: 'wear.partial', message: `Only the head part is wearable in Java (3D item models render in the head slot only). Not worn: ${out.unwornParts.join(', ')}` });
      // The complete piece is still exported as a display item model.
      out.display = buildJavaModel(model, { ...base, anchor: { kind: 'display', ...user } });
    }
  } else if (cat === 'back') {
    /*
     * Back pieces are worn on the player's head slot (the convention of commercial Java wing/backpack packs),
     * e.g. ItemsAdder `behaviours.hat` backpacks): display.head translates the model behind the torso, so the
     * piece hugs the back and leans with the body while sneaking.
     *
     * The wing fans arrive through preparedModel(), which gives their zero-thickness rotated planes a real
     * 2 px thickness (thickenRotatedPlanes below): the real 1.21.11 client culls ROTATED degenerate planes
     * that sweep more than ~7 px behind the body plane from every front-facing camera below head height —
     * the reported "wings invisible from the front" defect (verified with in-game probes). A real slab
     * survives that cull, keeps the exact fan geometry, UVs and attachment, and its 2 px rim faces are
     * invisible at game scale.
     */
    const anchor: Anchor = { kind: 'player_head', neckY: PLAYER_NECK_Y, ...user };
    out.wearable = buildJavaModel(model, { ...base, pivot: [0, PLAYER_NECK_Y, 0], anchor });
    out.wearMode = 'head_slot';
  } else {
    out.display = buildJavaModel(model, { ...base, anchor: { kind: 'display', ...user } });
    const eq = bakeEquipment(cos, model);
    if (eq) {
      out.equipment = { piece: eq, assetId: `${opts.namespace}:${itemId}` };
      out.wearMode = 'limb_slot';
      const zone = eq.slot === 'chest' ? 'chest (shirt)' : eq.slot === 'legs' ? 'legs (trousers)' : 'feet (boots)';
      diagnostics.push({
        level: 'info', code: 'wear.limb_slot',
        message: `Worn on the ${zone} through a 1.21.4+ equipment layer baked from the source${eq.fromTexture ? ' texture' : ' geometry'}${eq.fromTexture && eq.fromGeometry ? ' and geometry' : ''}.`,
      });
      for (const w of eq.warnings) diagnostics.push({ level: 'warning', code: 'equipment.bake', message: w });
      if (eq.frameCount > 1) {
        diagnostics.push({
          level: 'info', code: 'equipment.animation_limit',
          message: `The source texture animates ${eq.frameCount} frames. The ${eq.slot} armour layer Minecraft draws while worn cannot animate (vanilla limit), so it shows frame 0; the animated texture ships with the item model, so the icon and the item in hand keep the full animation.`,
        });
      }
    } else {
      diagnostics.push({
        level: 'warning', code: 'wear.unsupported',
        message: `${cat} pieces follow ${[...boneParts].join(', ') || 'the body'}; Java cannot attach models to limbs without a custom player model, so this piece is exported as a display item`,
      });
    }
  }
  for (const r of [out.wearable, out.display]) if (r) for (const d of r.diagnostics) if (!diagnostics.some((x) => x.code === d.code && x.message === d.message)) diagnostics.push(d);
  return out;
}

// ---------- full-body split: one persona suit becomes several wearable items ----------

export type CosmeticZone = 'head' | 'top' | 'legs';

const ZONE_KEYWORDS: Array<[RegExp, CosmeticZone]> = [
  [/head|helmet|hat(?!e)|hood|mask|crown|horn|ear|glasses|goggle|hair/i, 'head'],
  [/leg|pant|trouser|jean|sock|boot|shoe|knee|thigh/i, 'legs'],
];

const zoneOfBoneName = (name: string): CosmeticZone | undefined => {
  for (const [re, z] of ZONE_KEYWORDS) if (re.test(name)) return z;
  if (/body|torso|coat|jacket|shirt|vest|chest|belt|hip|waist|dress|skirt|suit|armor|armour|apron|cape|sleeve|arm|hand|glove|shoulder/i.test(name)) return 'top';
  return undefined;
};

/** Follows the skeleton-parent chain until it hits a known persona bone, then zones it. */
function boneZone(b: { name: string; skeletonParent?: string }, bones: Map<string, { name: string; skeletonParent?: string }>): CosmeticZone | undefined {
  let cur: string | undefined = b.name;
  for (let i = 0; cur && i < 16; i++) {
    const z = zoneOfBoneName(cur);
    if (z) return z;
    cur = bones.get(cur)?.skeletonParent;
  }
  return undefined;
}

const PART_SUFFIX: Record<Exclude<CosmeticZone, 'head'>, string> = { top: '_top', legs: '_legs' };
const PART_LABEL: Record<Exclude<CosmeticZone, 'head'>, string> = { top: 'Top', legs: 'Legs' };

/**
 * Splits a multi-zone piece (suit / dress / hooded outfit) into the wearable items Java can actually
 * render: the head part wears the head slot as a 3D model, while the torso+arms and legs parts become
 * equipment items worn on their own armour slots. Without the split a suit loses every part except
 * its hood when worn — Java item models render in the head slot only. The original item id stays on
 * the dominant zone; the other zones get `_helmet` / `_top` / `_legs` suffixed sibling items.
 */
export function convertCosmeticParts(cos: PersonaCosmetic, opts: ConvertOptions): ConvertedCosmetic[] {
  const main = convertCosmetic(cos, opts);
  if (main.wearMode === 'emote') return [main];
  const model = preparedModel(cos, opts);
  if (!model) return [main];
  const boneMap = new Map(model.bones.map((b) => [b.name, { name: b.name, skeletonParent: b.skeletonParent }]));
  const zones = new Map<CosmeticZone, string[]>();
  for (const b of model.bones) {
    if (!b.cubes.length) continue;
    const z = boneZone(b, boneMap) ?? 'top';
    zones.set(z, [...(zones.get(z) ?? []), b.name]);
  }
  const present = (['head', 'top', 'legs'] as const).filter((z) => zones.has(z));
  // Single-zone piece: the whole-model conversion already wears it correctly.
  if (present.length <= 1) return [main];

  // Whether a 'top' zone carries arm bones. The leggings slot renders the torso box natively, so a
  // body-only torso zone (trousers hip bands, waistcoats) never earns its own chest item.
  const zoneHasArms = (names: string[]) => names.some((n) => { const b = boneMap.get(n); return !!b && (resolveLimb(b, boneMap) === 'armRight' || resolveLimb(b, boneMap) === 'armLeft'); });

  const display = main.display ?? main.wearable;
  const user = { offset: (opts.overrides?.[cos.id] ?? {}).offset ?? cos.attachment.offset, rotation: (opts.overrides?.[cos.id] ?? {}).rotation ?? cos.attachment.rotation, scale: (opts.overrides?.[cos.id] ?? {}).scale ?? cos.attachment.scale };
  const base = { mcVersion: opts.mcVersion, textures: cos.textures, texturePath: (t: IrTexture) => texturePathFor(opts.namespace, cos.id, t), pivot: cos.attachment.pivot };
  const st = geometryStats(model);
  const shareOf = (z: CosmeticZone) => (z === 'head' ? st.share.head : z === 'legs' ? st.share.legs : st.share.torso + st.share.arms);
  // The metadata piece type names what the item IS (persona_bottom = trousers, persona_hood = hood,
  // ...), so when its zone is present it keeps the original item id; otherwise the largest zone wins.
  const META_ZONE: Partial<Record<string, CosmeticZone>> = {
    persona_head: 'head', persona_face_accessory: 'head', persona_hood: 'head',
    persona_top: 'top', persona_outerwear: 'top', persona_arms: 'top', persona_hand: 'top',
    persona_bottom: 'legs', persona_legs: 'legs', persona_high_pants: 'legs', persona_feet: 'legs',
  };
  const hinted = META_ZONE[cos.metadata.pieceType];
  const dominant = hinted && present.includes(hinted) ? hinted : present.reduce((a, b) => (shareOf(b) > shareOf(a) ? b : a), present[0]);
  const suffixFor = (z: CosmeticZone) => (z === 'head' ? '_helmet' : PART_SUFFIX[z as Exclude<CosmeticZone, 'head'>]);
  // Every zone with geometry earns its own wearable item — dropping a zone loses that part for good
  // (the 3D display model cannot be worn). The single exception: a body-only zone (waistbands, hip
  // bands, waistcoats) on a legs-dominant piece merges into the legs item, because the leggings slot
  // renders the torso box natively — its art still ships, just without a separate chest item.
  const keptZones = present.filter((z) => {
    if (z === 'head') return true;
    if (z === dominant) return true;
    if (dominant === 'legs' && z === 'top' && !zoneHasArms(zones.get(z)!)) return false;
    return true;
  });
  const dropped = present.filter((z) => !keptZones.includes(z));
  const parts: ConvertedCosmetic[] = [];
  for (const z of keptZones) {
    const zoneBones = new Set(zones.get(z)!);
    // The torso box renders on BOTH the chest and the leggings slot: a legs-dominant main part keeps
    // the body-zone geometry so the hip band ships with the trousers instead of a separate chest item.
    if (z === 'legs' && zones.has('top')) {
      for (const bn of zones.get('top')!) {
        const b = boneMap.get(bn);
        if (b && resolveLimb(b, boneMap) === 'body') zoneBones.add(bn);
      }
    }
    const partModel: IrModel = { ...model, bones: model.bones.filter((b) => zoneBones.has(b.name) || (b.skeletonParent && zoneBones.has(b.skeletonParent))) };
    const isMain = z === dominant;
    if (z === 'head') {
      if (isMain && main.wearMode === 'head_slot') { parts.push(main); continue; }
      const headPart: ConvertedCosmetic = {
        cosmetic: { ...cos, metadata: isMain ? cos.metadata : { ...cos.metadata, displayName: `${cos.metadata.displayName} — Head` } },
        itemId: isMain ? cos.id : `${cos.id}${suffixFor(z)}`,
        wearMode: 'head_slot',
        unwornParts: [],
        wearable: main.wearMode === 'head_slot' ? main.wearable : undefined,
        display,
        textures: main.textures,
        diagnostics: [{ level: 'info', code: 'wear.split', message: `Head part of ${cos.metadata.displayName}; worn together with its sibling items.` }],
      };
      if (!headPart.wearable) {
        const anchor: Anchor = { kind: 'player_head', neckY: PLAYER_NECK_Y, ...user };
        headPart.wearable = buildJavaModel(partModel, { ...base, anchor });
      }
      for (const d of headPart.wearable?.diagnostics ?? []) headPart.diagnostics.push(d);
      parts.push(headPart);
      continue;
    }
    const partCos: PersonaCosmetic = {
      ...cos,
      metadata: { ...cos.metadata, pieceType: z === 'top' ? 'persona_top' : 'persona_bottom', displayName: isMain ? cos.metadata.displayName : `${cos.metadata.displayName} — ${PART_LABEL[z as Exclude<CosmeticZone, 'head'>]}` },
      classification: { ...cos.classification, category: z === 'top' ? 'body' : 'legs' },
    };
    const part: ConvertedCosmetic = {
      cosmetic: partCos,
      itemId: isMain ? cos.id : `${cos.id}${suffixFor(z)}`,
      wearMode: 'not_wearable',
      unwornParts: [],
      display,
      textures: main.textures,
      diagnostics: [{ level: 'info', code: 'wear.split', message: `${z === 'top' ? 'Torso + arms' : 'Legs'} part of ${cos.metadata.displayName}; worn together with its sibling items.` }],
    };
    const eq = bakeEquipment(partCos, partModel);
    if (eq) {
      part.equipment = { piece: eq, assetId: `${opts.namespace}:${part.itemId}` };
      part.wearMode = 'limb_slot';
      for (const w of eq.warnings) part.diagnostics.push({ level: 'warning', code: 'equipment.bake', message: w });
    } else {
      // No bakeable limb art (e.g. texture-only zones): the zone model wears the head slot instead.
      const anchor: Anchor = { kind: 'player_head', neckY: PLAYER_NECK_Y, ...user };
      part.wearable = buildJavaModel(partModel, { ...base, anchor });
      part.wearMode = 'head_slot';
    }
    for (const d of part.wearable?.diagnostics ?? []) part.diagnostics.push(d);
    parts.push(part);
  }
  // The unscoped "only the head part is wearable" warning no longer applies: the siblings carry the rest.
  for (const p of parts) {
    p.diagnostics = p.diagnostics.filter((d) => d.code !== 'wear.partial');
    p.unwornParts = [];
  }
  const carrier = parts.find((p) => p.itemId === cos.id) ?? parts[0];
  if (dropped.length) {
    const names = dropped.flatMap((z) => zones.get(z)!);
    carrier.diagnostics.push({
      level: 'info', code: 'wear.zone_dropped',
      message: `${Math.round(dropped.reduce((s, z) => s + shareOf(z), 0) * 100)}% of the geometry (${[...new Set(names)].join(', ')}) is too small for its own armour slot; it stays on the 3D display model and the icon.`,
    });
  }
  carrier.diagnostics.push({
    level: 'info', code: 'wear.split_summary',
    message: `Multi-zone piece exported as ${parts.length} wearable items: ${parts.map((p) => p.itemId).join(', ')}. Wear them together for the complete outfit.`,
  });
  return parts;
}

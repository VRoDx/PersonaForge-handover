import * as yaml from 'js-yaml';
import type {
  Diagnostic, FaceName, IrBone, IrCube, IrFace, IrModel, IrTexture, PersonaCosmetic, PersonaMetadata, PersonaSourceFile, Vec3,
} from '../ir/types.js';
import { autoAttachment, classify } from '../analysis/classify.js';
import { HEAD_PX_PER_UNIT, PLAYER_NECK_Y, displayRotationMatrix } from '../convert/javaModel.js';
import { add, apply, mulS, mulV, roundV, sub } from '../math/mat.js';
import { decodePng } from './png.js';
import { parseLenientJson } from './lenientJson.js';
import { buildTexture, detectLayout } from './textures.js';

/*
 * Java pack source support: accepts Java-edition resource packs and ItemsAdder packs — the format most
 * "made from scratch" cosmetics are authored in (Blockbench Java Block/Item models exported for
 * ItemsAdder, Oraxen or Nexo). They are converted into the same IR the Bedrock persona path uses, so the
 * piece can be re-exported for any of the five target plugins — keeping flipbook texture animations
 * (.png.mcmeta frametime), element rotations and the worn placement encoded in the model's display.head.
 */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export function slugify(s: string): string {
  const out = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return out || 'cosmetic';
}

interface ModelFile { id: string; ns: string; rel: string; entryIdx: number }
interface TextureFile { id: string; ns: string; rel: string; entryIdx: number; mcmetaIdx?: number }
interface PackLayout {
  models: Map<string, ModelFile>;
  textures: Map<string, TextureFile>;
  displayNames: Map<string, string>;
}

const skipEntry = (p: string) => p.startsWith('__MACOSX/') || base(p).startsWith('._') || p.includes('/ia_auto_gen') || base(p).toLowerCase().endsWith('.zip');

/** Java model ids that are alternate states of a base item, not standalone cosmetics. */
const STATE_SUFFIX = /_(0|1|2|3|4|5|opening|cast|blocking|charged|standing|alert|pulling_0|pulling_1|pulling_2)$/;
const isModelState = (id: string, ids: Set<string>) => {
  const stem = id.replace(STATE_SUFFIX, '');
  return stem !== id && ids.has(stem);
};

/** Guesses what the model is worn on from its name, so the right wearing mode is picked. */
function namePieceType(id: string): { type: string; skeletonParent?: string } {
  // Normalise separators so that "mypack:item/mypack/wings" and "test_hat" both match.
  const s = id.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  if (/(^|_)(wings?|elytra|backpack|cape|cloak|quiver|satchel|jetpack|wingspan)(_|$|\b)/.test(s)) return { type: 'persona_back', skeletonParent: 'head' };
  if (/(^|_)(hat|helmet|crown|halo|antlers?|horns?|ears?|headphones?|headband|tophat)(_|$|\b)/.test(s)) return { type: 'persona_head', skeletonParent: 'head' };
  if (/(^|_)(mask|glasses|eyepatch|monocle|visor|goatee)(_|$|\b)/.test(s)) return { type: 'persona_face_accessory', skeletonParent: 'head' };
  if (/(^|_)(necklace|neck|choker|torc|torque|collar|amulet|pendant|scarf|scarve|necktie|bowtie)(_|$|\b)/.test(s)) return { type: 'persona_necklace', skeletonParent: 'head' };
  if (/(^|_)(sword|axe|bow|pickaxe|shovel|hoe|trident|staff|wand|scythe|hammer|spear|greatsword|dagger|katana|key|rod|crossbow|blaster|gun|shield)(_|$|\b)/.test(s)) return { type: 'persona_hand', skeletonParent: 'rightItem' };
  return { type: 'unknown' };
}

/** Fallback anchor (IR px) when the source model has no display.head to reconstruct the worn position from. */
const FALLBACK_ANCHOR: Record<string, Vec3> = {
  persona_back: [0, 17, 5], persona_head: [0, 28, 0], persona_face_accessory: [0, 27, -4.5],
  persona_necklace: [0, 23, -3.5], persona_hand: [5, 16, 0], unknown: [0, 18, 0],
};

const titleCase = (s: string) => s.replace(/[_-]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());
/** Strips MiniMessage / legacy colour codes from ItemsAdder display names. */
const cleanName = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&[0-9a-fk-orx]/gi, '').replace(/[§][0-9a-fk-orx]/gi, '').trim();

function scanLayout(entries: ZipEntry[], diags: Diagnostic[]): PackLayout {
  const models = new Map<string, ModelFile>();
  const textures = new Map<string, TextureFile>();
  const displayNames = new Map<string, string>();
  const configIdxs: number[] = [];
  const putModel = (ns: string, rel: string, i: number) => {
    const id = `${ns}:${rel}`;
    if (!models.has(id)) models.set(id, { id, ns, rel, entryIdx: i });
  };
  const putTexture = (ns: string, rel: string, i: number) => {
    const id = `${ns}:${rel}`;
    const mc = entries.findIndex((x) => x.path === `${entries[i].path}.mcmeta`);
    if (!textures.has(id)) textures.set(id, { id, ns, rel, entryIdx: i, mcmetaIdx: mc >= 0 ? mc : undefined });
  };
  const NAMESPACED_MODEL = /^(?:.*\/)?assets\/([^/]+)\/models\/(.+)\.json$/;
  const NAMESPACED_TEXTURE = /^(?:.*\/)?assets\/([^/]+)\/textures\/(.+)\.png$/;
  const PACK_MODEL = /^(?:.*\/)?pack\/models\/([^/]+)\/(.+)\.json$/;
  const PACK_TEXTURE = /^(?:.*\/)?pack\/textures\/([^/]+)\/(.+)\.png$/;
  const BARE_MODEL = /^(?:([^/]+)\/)?models\/(.+)\.json$/;
  const BARE_TEXTURE = /^(?:([^/]+)\/)?textures\/(.+)\.png$/;
  const CONFIG = /(^|\/)configs?\/[^/]+\.yml$/;
  entries.forEach((e, i) => {
    const p = e.path;
    if (skipEntry(p)) return;
    let m = NAMESPACED_MODEL.exec(p) ?? PACK_MODEL.exec(p);
    if (m) { putModel(m[1], m[2], i); return; }
    m = BARE_MODEL.exec(p);
    if (m) { putModel(m[1] || 'pack', m[2], i); return; }
    m = NAMESPACED_TEXTURE.exec(p) ?? PACK_TEXTURE.exec(p);
    if (m) { putTexture(m[1], m[2], i); return; }
    m = BARE_TEXTURE.exec(p);
    if (m) { putTexture(m[1] || 'pack', m[2], i); return; }
    if (CONFIG.test(p)) configIdxs.push(i);
  });
  // ItemsAdder configs give the real display names per model path.
  for (const i of configIdxs) {
    try {
      const doc = yaml.load(Buffer.from(entries[i].data).toString('utf8')) as unknown;
      if (!isObj(doc) || !isObj(doc.items)) continue;
      const ns = isObj(doc.info) && typeof doc.info.namespace === 'string' ? doc.info.namespace : '';
      for (const val of Object.values(doc.items)) {
        if (!isObj(val) || !isObj(val.resource)) continue;
        const mp = val.resource.model_path;
        if (typeof mp !== 'string') continue;
        const id = mp.includes(':') ? mp : `${ns || 'pack'}:${mp.replace(/^\/+/, '')}`;
        const dn = typeof val.display_name === 'string' ? cleanName(val.display_name) : '';
        if (dn) displayNames.set(id, dn);
      }
    } catch (err) {
      diags.push({ level: 'warning', code: 'java.config_parse', message: `${entries[i].path} could not be read for display names: ${(err as Error).message}` });
    }
  }
  return { models, textures, displayNames };
}

/** True when the archive holds Java item models together with a texture folder (resource pack / ItemsAdder layout). */
export function looksLikeJavaPack(entries: ZipEntry[]): boolean {
  const l = scanLayout(entries, []);
  return l.models.size > 0 && l.textures.size > 0;
}

interface MergedModel {
  doc: Record<string, unknown>;
  textures: Record<string, string>;
  display: Record<string, Record<string, unknown>>;
}

/** Follows the model's parent chain (inside the pack) to merge textures / display. */
function resolveModel(l: PackLayout, entries: ZipEntry[], file: ModelFile, diags: Diagnostic[]): MergedModel | undefined {
  const seen = new Set<string>();
  const chain: Array<{ doc: Record<string, unknown> | undefined }> = [];
  let cur: ModelFile | undefined = file;
  for (let guard = 0; cur && guard < 32 && !seen.has(cur.id); guard++) {
    seen.add(cur.id);
    let doc: Record<string, unknown> | undefined;
    try {
      const r = parseLenientJson(Buffer.from(entries[cur.entryIdx].data).toString('utf8'));
      if (isObj(r.value)) doc = r.value;
    } catch { /* treated as missing below */ }
    chain.unshift({ doc });
    if (!doc) break;
    const parent = typeof doc.parent === 'string' ? doc.parent : undefined;
    if (!parent) break;
    cur = l.models.get(parent);
    if (!cur && !parent.startsWith('minecraft:') && !/^(block|item|builtin|entity)\b/.test(parent)) {
      diags.push({ level: 'warning', code: 'java.parent_missing', message: `${file.id}: parent model ${parent} is not in the pack; its textures/display may be incomplete` });
    }
    if (!cur) break;
  }
  const own = chain[chain.length - 1]?.doc;
  if (!own) return undefined;
  const textures: Record<string, string> = {};
  const display: Record<string, Record<string, unknown>> = {};
  for (const { doc } of chain) {
    if (!doc) continue;
    if (isObj(doc.textures)) for (const [k, v] of Object.entries(doc.textures)) if (typeof v === 'string') textures[k] = v;
    if (isObj(doc.display)) for (const [k, v] of Object.entries(doc.display)) if (isObj(v)) display[k] = { ...display[k], ...v };
  }
  return { doc: own, textures, display };
}

interface Mcmeta { frametime?: number; frames?: number; width?: number; height?: number }

function readMcmeta(entries: ZipEntry[], idx?: number): Mcmeta | undefined {
  if (idx === undefined) return undefined;
  try {
    const j = parseLenientJson(Buffer.from(entries[idx].data).toString('utf8'));
    if (!isObj(j.value) || !isObj(j.value.animation)) return undefined;
    const a = j.value.animation;
    const frames = Array.isArray(a.frames) ? a.frames.length : undefined;
    return {
      frametime: typeof a.frametime === 'number' ? a.frametime : undefined,
      frames,
      width: typeof a.width === 'number' ? a.width : undefined,
      height: typeof a.height === 'number' ? a.height : undefined,
    };
  } catch { return undefined; }
}

/** Decodes every pack texture the model paints, working out the animation layout from the mcmeta. */
function loadTextures(l: PackLayout, entries: ZipEntry[], usedPaths: Set<string>, diags: Diagnostic[]): { list: IrTexture[]; byPath: Map<string, IrTexture> } {
  const list: IrTexture[] = [];
  const byPath = new Map<string, IrTexture>();
  const usedIds = new Set<string>();
  const textureId = (b: string) => {
    let id = slugify(b);
    for (let n = 2; usedIds.has(id); n++) id = `${b}_${n}`;
    usedIds.add(id);
    return id;
  };
  for (const path of [...usedPaths].sort()) {
    const tf = l.textures.get(path);
    if (!tf) { diags.push({ level: 'error', code: 'texture.missing', message: `Texture ${path} is referenced by a model but is not in the pack` }); continue; }
    const e = entries[tf.entryIdx];
    const mc = readMcmeta(entries, tf.mcmetaIdx);
    try {
      const img = decodePng(e.data);
      // Frame count: an explicit mcmeta frames list wins; otherwise Java reads square frames top to
      // bottom, or a grid of width x height cells when the mcmeta gives them (row by row).
      let declaredFrames: number | undefined;
      let hint: { w: number; h: number } | undefined;
      if (mc?.width && mc.height) {
        const cols = Math.floor(img.width / mc.width), rows = Math.floor(img.height / mc.height);
        if (cols * rows > 1) { declaredFrames = cols * rows; hint = { w: mc.width, h: mc.height }; }
      } else if (img.height > img.width && img.height % img.width === 0) {
        declaredFrames = img.height / img.width;
      }
      if (mc?.frames) declaredFrames = Math.max(1, mc.frames);
      const t = buildTexture(textureId(base(e.path).replace(/\.png$/i, '')), e.path, e.data, 'geometry', declaredFrames, declaredFrames ? true : undefined).texture;
      if (hint && (t.frameWidth !== hint.w || t.frameHeight !== hint.h)) {
        const d = detectLayout(img, declaredFrames, true, hint);
        t.frameWidth = d.frameWidth; t.frameHeight = d.frameHeight; t.frameCount = d.frameCount; t.layout = d.layout;
      }
      if (mc?.frametime !== undefined) t.sourceFrameTime = Math.max(1, Math.round(mc.frametime));
      list.push(t); byPath.set(path, t);
      if (mc?.frames && mc.frames > 1) diags.push({ level: 'info', code: 'java.frame_order', message: `${path}: the mcmeta lists an explicit frame order (${mc.frames} frames); it is exported playing frames 0…${mc.frames - 1} in order` });
    } catch (err) {
      diags.push({ level: 'error', code: 'texture.decode', message: `${e.path} could not be decoded as PNG: ${(err as Error).message}` });
    }
  }
  return { list, byPath };
}

const faceKey = (ref: string): string | undefined => (ref.startsWith('#') ? ref.slice(1) : undefined);

export interface JavaIrModel { model: IrModel; textures: IrTexture[]; keepAuthored: boolean }


/** Converts one Java item model into an IR model in player space. */
function javaModelToIr(
  l: PackLayout, entries: ZipEntry[], file: ModelFile, merged: MergedModel, diags: Diagnostic[],
): JavaIrModel | undefined {
  if (!Array.isArray(merged.doc.elements) || !merged.doc.elements.length) return undefined;
  const elements = merged.doc.elements as unknown[];

  // Which pack textures does this model actually paint?
  const usedPaths = new Set<string>();
  for (const el of elements) {
    if (!isObj(el) || !isObj(el.faces)) continue;
    for (const f of Object.values(el.faces)) {
      if (!isObj(f) || typeof f.texture !== 'string') continue;
      const key = faceKey(f.texture);
      const path = key ? merged.textures[key] : undefined;
      if (path && !path.startsWith('minecraft:')) usedPaths.add(path);
    }
  }
  if (!usedPaths.size) {
    diags.push({ level: 'error', code: 'java.no_textures', message: `${file.id}: every face points at a texture outside the pack (minecraft:* or unresolved); nothing to convert` });
    return undefined;
  }
  const { list: textures, byPath: texByPath } = loadTextures(l, entries, usedPaths, diags);
  if (!textures.length) return undefined;

  // Worn placement: reconstruct where the author put the piece by inverting the head-slot display
  // transform. Our exporter maps player px -> model units with 0.625 px per unit, centred at (8,8,8)
  // and with the model centre at the head centre (y = neck + 4); see javaModel.ts for the forward maths.
  const head = merged.display.head;
  let xf: (p: Vec3) => Vec3;
  let keepAuthored = false;
  if (isObj(head)) {
    const arr = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    const rot = Array.isArray(head.rotation) && head.rotation.length === 3 ? head.rotation.map((n) => arr(n, 0)) : [0, 0, 0];
    const tr = Array.isArray(head.translation) && head.translation.length === 3 ? head.translation.map((n) => arr(n, 0)) : [0, 0, 0];
    const s1 = Array.isArray(head.scale) ? arr(head.scale[0], 1) : arr(head.scale, 1);
    const R = displayRotationMatrix([rot[0], rot[1], rot[2]]);
    const S: Vec3 = [s1 || 1, s1 || 1, s1 || 1];
    const eight: Vec3 = [8, 8, 8];
    const neck: Vec3 = [0, PLAYER_NECK_Y + 4, 0];
    xf = (p: Vec3) => add(mulS(add(apply(R, mulV(sub(p, eight), S)), [tr[0], tr[1], tr[2]]), HEAD_PX_PER_UNIT), neck);
    keepAuthored = true;
    if ((Math.abs(S[0] / S[1] - 1) > 0.02 || Math.abs(S[1] / S[2] - 1) > 0.02) && (rot[0] || rot[1] || rot[2])) {
      diags.push({ level: 'warning', code: 'java.nonuniform_display', message: `${file.id}: display.head combines rotation with a non-uniform scale; rotated cubes may shear slightly` });
    }
  } else {
    xf = (p) => p;
  }

  const named = namePieceType(file.id);
  const cubes: IrCube[] = [];
  const pushCube = (el: Record<string, unknown>, i: number) => {
    const from = vec3Of(el.from), to = vec3Of(el.to);
    if (!from || !to) { diags.push({ level: 'warning', code: 'java.cube_invalid', message: `${file.id}: element ${i} has no valid from/to and was skipped` }); return; }
    if (el.type === 'mesh') { diags.push({ level: 'warning', code: 'java.mesh_skipped', message: `${file.id}: element ${i} is a mesh (free-form vertices); meshes are not supported and it was skipped` }); return; }
    const faces: Partial<Record<FaceName, IrFace>> = {};
    if (isObj(el.faces)) {
      for (const key of ['north', 'east', 'south', 'west', 'up', 'down'] as FaceName[]) {
        const f = el.faces[key];
        if (!isObj(f)) continue;
        const uv = Array.isArray(f.uv) && f.uv.length === 4 && f.uv.every((n) => typeof n === 'number') ? (f.uv as number[]) : undefined;
        const ref = typeof f.texture === 'string' ? faceKey(f.texture) : undefined;
        const path = ref ? merged.textures[ref] : undefined;
        const tex = path ? texByPath.get(path) : undefined;
        if (!uv || !tex) {
          if (uv && path && path.startsWith('minecraft:')) diags.push({ level: 'info', code: 'java.vanilla_face', message: `${file.id}: element ${i} face ${key} uses the vanilla texture ${path}; the face was dropped` });
          continue;
        }
        // The game reads Java UVs as 0..16 across one animation frame ("sprite").
        const su = tex.frameWidth / 16, sv = tex.frameHeight / 16;
        const rot = typeof f.rotation === 'number' ? f.rotation : 0;
        faces[key] = { uv: [uv[0] * su, uv[1] * sv, uv[2] * su, uv[3] * sv], texture: tex.id, ...(rot ? { rotation: ((Math.round(rot / 90) * 90) % 360 + 360) % 360 } : {}) };
      }
    }
    if (!Object.keys(faces).length) return;
    // display.head transform of the 8 corners (rotation/scale turns the box into its AABB)
    const corners: Vec3[] = [];
    for (let c = 0; c < 8; c++) corners.push(xf([c & 1 ? to[0] : from[0], c & 2 ? to[1] : from[1], c & 4 ? to[2] : from[2]]));
    const nf: Vec3 = [Infinity, Infinity, Infinity], nt: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const cr of corners) for (let k = 0; k < 3; k++) { nf[k] = Math.min(nf[k], cr[k]); nt[k] = Math.max(nt[k], cr[k]); }
    const rotObj = isObj(el.rotation) ? el.rotation : undefined;
    let origin = vec3Of(rotObj?.origin) ?? [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2] as Vec3;
    origin = xf(origin);
    const rotation: Vec3 = [0, 0, 0];
    if (rotObj) {
      if (typeof rotObj.angle === 'number' && typeof rotObj.axis === 'string') {
        const axis: 0 | 1 | 2 | -1 = rotObj.axis === 'x' ? 0 : rotObj.axis === 'y' ? 1 : rotObj.axis === 'z' ? 2 : -1;
        if (axis >= 0) rotation[axis as 0 | 1 | 2] = rotObj.angle;
      } else if (['x', 'y', 'z'].every((k) => typeof rotObj[k] === 'number')) {
        rotation[0] = rotObj.x as number; rotation[1] = rotObj.y as number; rotation[2] = rotObj.z as number;
      }
    }
    cubes.push({
      id: `${file.id}#${cubes.length}`, name: typeof el.name === 'string' ? el.name : `cube_${cubes.length + 1}`,
      from: roundV(nf, 3), to: roundV(nt, 3), origin: roundV(origin, 3), rotation, inflate: 0, mirror: false, faces,
    });
  };
  elements.forEach((el, i) => { if (isObj(el)) pushCube(el, i); });
  if (!cubes.length) { diags.push({ level: 'error', code: 'java.no_cubes', message: `${file.id}: no convertible element was found` }); return undefined; }

  if (!keepAuthored) {
    // No display.head: the author never said where the piece sits when worn; park it at the anchor for its kind.
    const anchor = FALLBACK_ANCHOR[named.type] ?? FALLBACK_ANCHOR.unknown;
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const c of cubes) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], c.from[k]); max[k] = Math.max(max[k], c.to[k]); }
    const centre: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const d = sub(anchor, centre);
    for (const c of cubes) {
      c.from = roundV(add(c.from, d), 3); c.to = roundV(add(c.to, d), 3); c.origin = roundV(add(c.origin, d), 3);
    }
    diags.push({ level: 'info', code: 'java.placed_at_anchor', message: `${file.id} has no display.head placement; the model was centred on the default ${named.type.replace('persona_', '')} position. Adjust offset / rotation / scale on the Inspector page` });
  }

  const rel = file.rel.replace(/\.[a-z]+$/i, '');
  const boneName = slugify(`${file.ns}_${base(rel)}`);
  const pivot: Vec3 = [0, 0, 0];
  for (const c of cubes) { pivot[0] += c.origin[0] / cubes.length; pivot[1] += c.origin[1] / cubes.length; pivot[2] += c.origin[2] / cubes.length; }
  const bone: IrBone = {
    id: boneName, name: boneName, skeletonParent: named.skeletonParent, pivot: roundV(pivot, 3), rotation: [0, 0, 0], cubes, children: [], provenance: 'original',
  };
  const model: IrModel = {
    identifier: `geometry.java.${file.ns}.${slugify(rel.replace(/\//g, '_'))}`,
    textureWidth: textures[0]!.frameWidth, textureHeight: textures[0]!.frameHeight, bones: [bone], textureId: textures[0]!.id, provenance: 'original',
  };
  return { model, textures, keepAuthored };
}

function vec3Of(v: unknown): Vec3 | undefined {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [v[0] as number, v[1] as number, v[2] as number] : undefined;
}

function kindOf(path: string): PersonaSourceFile['kind'] {
  const p = path.toLowerCase();
  if (p.endsWith('.png') || p.endsWith('.jpg') || p.endsWith('.jpeg')) return 'texture';
  if (p.endsWith('.mcmeta')) return 'animation';
  if (p.endsWith('.json')) return 'geometry';
  if (p.endsWith('.lang')) return 'lang';
  return 'other';
}

/** Inspects a Java resource pack / ItemsAdder pack (already unzipped). Each element-bearing model becomes one cosmetic. */
export function inspectJavaPackEntries(entries: ZipEntry[], sourceZip: string, sourceSha256: string): PersonaCosmetic[] {
  const diags: Diagnostic[] = [];
  const l = scanLayout(entries, diags);
  const out: PersonaCosmetic[] = [];
  const taken = new Set<string>();
  const usable = [...l.models.values()].filter((m) => !/(^|\/)(icon|_icon)$/.test(m.rel) && !isModelState(m.id, new Set(l.models.keys())));
  for (const file of usable.sort((a, b) => a.id.localeCompare(b.id))) {
    const localDiags: Diagnostic[] = [];
    const merged = resolveModel(l, entries, file, localDiags);
    if (!merged) { diags.push(...localDiags); continue; }
    const ir = javaModelToIr(l, entries, file, merged, localDiags);
    if (!ir) { diags.push(...localDiags); continue; }
    const { model, textures, keepAuthored } = ir;
    const named = namePieceType(file.id);
    const pieceName = base(file.rel).replace(/\.[a-z]+$/i, '');
    const displayName = l.displayNames.get(file.id) ?? titleCase(pieceName);
    const metadata: PersonaMetadata = {
      pieceId: file.id, pieceName, pieceType: named.type, displayName,
      geometrySources: [{ geometry: model.identifier }], textureSources: [], animationSources: [],
      raw: { source: 'java_pack', format: 'java_item_model' },
    };
    const classification = classify(metadata, model, false, textures.map((t) => t.role));
    const attachment = autoAttachment(classification.category, model, { keepAuthoredPosition: keepAuthored });
    let id = slugify(`${file.ns}_${pieceName}`);
    for (let n = 2; taken.has(id); n++) id = slugify(`${file.ns}_${pieceName}_${n}`);
    taken.add(id);
    out.push({
      id, sourceZip, sourceSha256, metadata,
      files: entries.map((e) => ({ path: e.path, size: e.data.length, kind: kindOf(e.path) })),
      content: 'geometry', textures, models: [model], animations: [],
      primaryModelId: model.identifier, classification, attachment,
      diagnostics: localDiags,
    });
  }
  return out;
}

type ZipEntry = { path: string; data: Uint8Array };

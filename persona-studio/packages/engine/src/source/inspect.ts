import { createHash } from 'node:crypto';
import type {
  ArmSize, BodySize, Diagnostic, FaceName, IrBone, IrCube, IrFace, IrModel, IrTexture, PersonaCosmetic, PersonaMetadata, PersonaSourceFile, Vec3,
} from '../ir/types.js';
import { isZip, readZip, type ZipEntry } from '../archive/safeZip.js';
import { autoAttachment, classify } from '../analysis/classify.js';
import { parseBedrockAnimations } from './bedrockAnimation.js';
import { synthesizeAmbientAnimation, flapParams } from '../animation/synth.js';
import { guessVariant, parseBedrockGeometry } from './bedrockGeometry.js';
import { inspectJavaPackEntries, looksLikeJavaPack } from './javaPack.js';
import { parseLenientJson } from './lenientJson.js';
import { buildTexture } from './textures.js';
import type { RgbaImage } from './png.js';

export function slugify(s: string): string {
  const out = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return out || 'cosmetic';
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const BODY_SIZES = ['tall', 'medium', 'small', 'smaller'];

function kindOf(path: string): PersonaSourceFile['kind'] {
  const p = path.toLowerCase();
  if (p.endsWith('.meta.json')) return 'metadata';
  if (base(p) === 'manifest.json') return 'manifest';
  if (p.endsWith('.png') || p.endsWith('.tga') || p.endsWith('.jpg') || p.endsWith('.jpeg')) return 'texture';
  if (p.endsWith('.lang') || base(p) === 'languages.json') return 'lang';
  if (p.endsWith('.animation.json') || /animations?\//.test(p)) return 'animation';
  if (p.endsWith('.geo.json') || p.endsWith('.geometry.json') || /geometry|models\//.test(p)) return p.endsWith('.json') ? 'geometry' : 'other';
  return 'other';
}

function textureId(file: string, used: Set<string>): string {
  const b = slugify(base(file).replace(/\.[a-z]+$/i, ''));
  let id = b;
  for (let n = 2; used.has(id); n++) id = `${b}_${n}`;
  used.add(id);
  return id;
}

function regionHasPixels(img: RgbaImage, x: number, y: number, w: number, h: number): boolean {
  for (let j = y; j < Math.min(img.height, y + h); j++) for (let i = x; i < Math.min(img.width, x + w); i++) if (img.data[(j * img.width + i) * 4 + 3] > 0) return true;
  return false;
}

/** Skin-style box UV for an 8x8x8 head at (u, v), scaled by k texels per pixel. */
function headBoxFaces(u: number, v: number, k: number, tex: string): Partial<Record<FaceName, IrFace>> {
  const r = (a: number, b: number, c: number, d: number): [number, number, number, number] => [(u + a) * k, (v + b) * k, (u + c) * k, (v + d) * k];
  return {
    east: { uv: r(0, 8, 8, 16), texture: tex }, north: { uv: r(8, 8, 16, 16), texture: tex },
    west: { uv: r(16, 8, 24, 16), texture: tex }, south: { uv: r(24, 8, 32, 16), texture: tex },
    up: { uv: r(16, 8, 8, 0), texture: tex }, down: { uv: r(24, 0, 16, 8), texture: tex },
  };
}

/**
 * Face-layer textures (use_face_uv) are 32x32-per-frame head sheets: rows 0-15 hold the head box, rows 16-31 the
 * overlay box. Bedrock paints them onto the skin; Java cannot repaint a skin, so the layer is rebuilt as thin shells
 * around the head. The geometry is synthetic and is tagged 'reconstructed'.
 */
function faceLayerBone(tex: IrTexture, img: RgbaImage): IrBone | null {
  const k = tex.frameWidth / 32;
  if (!Number.isInteger(k) || k < 1 || tex.frameHeight < 16 * k) return null;
  const cubes: IrCube[] = [];
  const layers: Array<{ v: number; inflate: number; name: string }> = [{ v: 0, inflate: 0.55, name: 'face_layer_base' }];
  if (tex.frameHeight >= 32 * k) layers.push({ v: 16, inflate: 0.8, name: 'face_layer_overlay' });
  for (const l of layers) {
    let any = false;
    for (let f = 0; f < tex.frameCount && !any; f++) {
      const fx = (f % tex.layout.columns) * tex.frameWidth, fy = Math.floor(f / tex.layout.columns) * tex.frameHeight;
      any = regionHasPixels(img, fx, fy + l.v * k, 32 * k, 16 * k);
    }
    if (!any) continue;
    cubes.push({
      id: `face_layer#${cubes.length}`, name: l.name, from: [-4, 24, -4], to: [4, 32, 4], origin: [0, 24, 0], rotation: [0, 0, 0],
      inflate: l.inflate, mirror: false, faces: headBoxFaces(0, l.v, k, tex.id),
    });
  }
  if (!cubes.length) return null;
  return { id: `face_layer_${tex.id}`, name: 'face_layer', parent: 'head', skeletonParent: 'head', pivot: [0, 24, 0], rotation: [0, 0, 0], cubes, children: [], provenance: 'reconstructed' };
}

/** Skin-style box UV faces for a limb box at (u, v) sized (dx, dy, dz), optional mirror (left limbs). */
function limbBoxFaces(u: number, v: number, dx: number, dy: number, dz: number, mirror: boolean, tex: string): Partial<Record<FaceName, IrFace>> {
  const r = (a: number, b: number, c: number, d: number): [number, number, number, number] => [a, b, c, d];
  const f: Record<FaceName, [number, number, number, number]> = {
    east: r(u, v + dz, u + dz, v + dz + dy),
    north: r(u + dz, v + dz, u + dz + dx, v + dz + dy),
    west: r(u + dz + dx, v + dz, u + dz + dx + dz, v + dz + dy),
    south: r(u + dz + dx + dz, v + dz, u + 2 * dz + 2 * dx, v + dz + dy),
    up: r(u + dz + dx, v + dz, u + dz, v),
    down: r(u + dz + dx + dx, v, u + dz + dx, v + dz),
  };
  if (mirror) {
    const e = f.east; f.east = f.west; f.west = e;
    for (const k of Object.keys(f) as FaceName[]) f[k] = [f[k][2], f[k][1], f[k][0], f[k][3]];
  }
  const out: Partial<Record<FaceName, IrFace>> = {};
  for (const k of Object.keys(f) as FaceName[]) out[k] = { uv: f[k], texture: tex };
  return out;
}

/**
 * Body-layer textures (persona tops, bottoms, boots without geometry) are 2x2 grids of 64x64 tiles
 * (one per Bedrock body size), each tile carrying the head-less skin layout shifted up one head row
 * (see PERSONA_TILE_BOXES in convert/equipment.ts). Bedrock paints them onto the player. Java cannot
 * repaint skins, so the garment is rebuilt as thin shells around the body boxes (torso, arms, legs)
 * and tagged 'reconstructed'. The same regions feed the 1.21.4+ equipment layers, so the piece is
 * still worn on its proper slot. Shells are built wherever the tile actually has art.
 */
const BODY_LIMB_ZONES: Record<string, Array<'body' | 'arms' | 'legs'>> = {
  persona_top: ['body', 'arms'], persona_dress: ['body', 'arms'], persona_outerwear: ['body', 'arms'],
  persona_arms: ['arms'], persona_hand: ['arms'],
  persona_bottom: ['legs', 'body'], persona_legs: ['legs', 'body'], persona_high_pants: ['legs', 'body'],
  persona_feet: ['legs'],
};

function bodyLayerBones(tex: IrTexture, img: RgbaImage, zones: Array<'body' | 'arms' | 'legs'>, covered: Set<string>): IrBone[] {
  // Persona tiles are half a frame wide (128px frame = 64px tile); HD pieces scale k.
  const tileW = tex.frameWidth >= 128 && tex.frameWidth % 128 === 0 ? tex.frameWidth / 2 : tex.frameWidth;
  const k = tileW / 64;
  if (!Number.isInteger(k) || k < 1 || tex.frameHeight < 64 * k) return [];
  const w = (x: number) => x * k;
  const bones: IrBone[] = [];
  const add = (name: string, skeletonParent: string, from: [number, number, number], to: [number, number, number], pivot: [number, number, number], baseUv: { u: number; v: number }, overlayUv: { u: number; v: number } | undefined, dx: number, dy: number, dz: number, mirror: boolean) => {
    if (covered.has(skeletonParent)) return;
    const cubes: IrCube[] = [];
    const faces = (box: { u: number; v: number }) => {
      const sample = limbBoxFaces(Math.round(box.u * k), Math.round(box.v * k), Math.round(dx * k), Math.round(dy * k), Math.round(dz * k), mirror, tex.id);
      const any = regionHasPixels(img, Math.round(box.u * k), Math.round(box.v * k), Math.round((2 * dz + 2 * dx) * k), Math.round((dz + dy) * k));
      return { cube: { id: `body_layer#${cubes.length}`, name: `${name}${cubes.length ? '_overlay' : '_base'}`, from, to, origin: pivot, rotation: [0, 0, 0] as Vec3, inflate: cubes.length ? 0.8 : 0.5, mirror, faces: sample }, any };
    };
    for (const box of overlayUv ? [baseUv, overlayUv] : [baseUv]) {
      const f = faces(box);
      if (f.any) cubes.push(f.cube);
    }
    if (!cubes.length) return;
    bones.push({ id: `body_layer_${name}`, name, parent: skeletonParent, skeletonParent, pivot: [...pivot] as Vec3, rotation: [0, 0, 0] as Vec3, cubes, children: [], provenance: 'reconstructed' });
  };
  // Head-less tile layout (rows shifted up one head row): arms beside the body in rows 1-2, legs in rows 3-4.
  if (zones.includes('body')) add('bodyArmor', 'body', [-4, 12, -2], [4, 24, 2], [0, 24, 0], { u: 16, v: 0 }, { u: 16, v: 16 }, 8, 12, 4, false);
  if (zones.includes('arms')) {
    add('leftArmArmor', 'leftArm', [-8, 12, -2], [-4, 24, 2], [-5, 22, 0], { u: 0, v: 0 }, { u: 0, v: 16 }, 4, 12, 4, true);
    add('rightArmArmor', 'rightArm', [4, 12, -2], [8, 24, 2], [5, 22, 0], { u: 40, v: 0 }, { u: 40, v: 16 }, 4, 12, 4, false);
  }
  if (zones.includes('legs')) {
    add('rightLegArmor', 'rightLeg', [-0.1, 0, -2], [3.9, 12, 2], [1.9, 12, 0], { u: 16, v: 32 }, { u: 16, v: 48 }, 4, 12, 4, false);
    add('leftLegArmor', 'leftLeg', [-3.9, 0, -2], [0.1, 12, 2], [-1.9, 12, 0], { u: 32, v: 32 }, { u: 32, v: 48 }, 4, 12, 4, true);
  }
  return bones;
}

export interface InspectResult {
  cosmetics: PersonaCosmetic[];
  /** Original bytes of each persona ZIP, keyed by cosmetic id. */
  sources: Map<string, Uint8Array>;
  errors: Array<{ file: string; error: string }>;
}

/** Inspects one persona package (already unzipped). One package always yields exactly one cosmetic. */
export function inspectPersonaEntries(entries: ZipEntry[], sourceZip: string, sourceSha256: string): PersonaCosmetic {
  const diagnostics: Diagnostic[] = [];
  const files: PersonaSourceFile[] = entries.map((e) => ({ path: e.path, size: e.data.length, kind: kindOf(e.path) }));
  const text = (e: ZipEntry) => Buffer.from(e.data).toString('utf8');
  const json = (e: ZipEntry): unknown => {
    try {
      const r = parseLenientJson(text(e));
      if (r.repaired) diagnostics.push({ level: 'info', code: 'json.repaired', message: `${e.path} needed cleanup (BOM, comments or trailing commas) before parsing` });
      return r.value;
    } catch (err) {
      diagnostics.push({ level: 'error', code: 'json.invalid', message: `${e.path} is not valid JSON: ${(err as Error).message}` });
      return undefined;
    }
  };
  const byKind = (k: PersonaSourceFile['kind']) => entries.filter((e) => kindOf(e.path) === k);
  if (entries.some((e) => e.path.toLowerCase().endsWith('.zip'))) {
    diagnostics.push({ level: 'warning', code: 'package.nested_zip', message: 'The package contains nested ZIP files; they are kept in the source archive but not converted' });
  }

  // ---- metadata ----
  const metas = byKind('metadata');
  let raw: Record<string, unknown> = {};
  if (!metas.length) diagnostics.push({ level: 'warning', code: 'package.no_metadata', message: 'No *.meta.json found; contents are inferred from file names' });
  else {
    if (metas.length > 1) diagnostics.push({ level: 'warning', code: 'package.multiple_metadata', message: `${metas.length} metadata files found; using ${metas[0].path}` });
    const j = json(metas[0]);
    if (isObj(j)) raw = j;
  }
  let officialTitle: string | undefined;
  const lang = entries.find((e) => /(^|\/)en_us\.lang$/i.test(e.path)) ?? entries.find((e) => e.path.toLowerCase().endsWith('.lang'));
  if (lang) {
    for (const line of text(lang).split(/\r?\n/)) {
      const m = /^\s*persona\.(.+?)\.title\s*=\s*(.+?)\s*(?:#.*)?$/.exec(line);
      if (m) { officialTitle = m[2].trim(); break; }
    }
  }
  // Browsers append " (1)" to repeated downloads; drop that and the "(persona)" tag.
  const zipTitle = sourceZip.replace(/\.zip$/i, '').replace(/\s*\(\d+\)\s*$/, '').replace(/\s*\(persona\)\s*$/i, '').trim();
  const pieceName = str(raw.piece_name) ?? zipTitle;
  const displayName = zipTitle || officialTitle || pieceName;
  const rootZone = Array.isArray(raw.zone) ? raw.zone.filter((z): z is string => typeof z === 'string') : undefined;
  const metadata: PersonaMetadata = {
    pieceId: str(raw.piece_id) ?? '', pieceName, pieceType: str(raw.piece_type) ?? 'unknown', displayName, officialTitle,
    geometrySources: (Array.isArray(raw.geometry_sources) ? raw.geometry_sources : []).filter(isObj).map((g) => ({
      geometry: str(g.geometry) ?? '', texture: str(g.texture),
      bodySize: BODY_SIZES.includes(g.body_size as string) ? (g.body_size as BodySize) : undefined,
      armSize: g.arm_size === 'slim' || g.arm_size === 'wide' ? (g.arm_size as ArmSize) : undefined,
      animated: typeof g.animated === 'boolean' ? g.animated : undefined, frames: typeof g.frames === 'number' ? g.frames : undefined,
      zone: Array.isArray(g.zone) ? g.zone.filter((z): z is string => typeof z === 'string') : rootZone,
    })),
    textureSources: (Array.isArray(raw.texture_sources) ? raw.texture_sources : []).filter(isObj).map((t) => ({
      texture: str(t.texture) ?? '', animated: typeof t.animated === 'boolean' ? t.animated : undefined,
      frames: typeof t.frames === 'number' ? t.frames : undefined, useFaceUv: typeof t.use_face_uv === 'boolean' ? t.use_face_uv : undefined,
    })),
    animationSources: (Array.isArray(raw.animation_sources) ? raw.animation_sources : []).filter(isObj).map((a) => ({
      name: str(a.name) ?? '', animationFile: str(a.animationFile) ?? str(a.animation_file) ?? '',
    })),
    raw,
  };

  // ---- textures ----
  const textures: IrTexture[] = [];
  const images = new Map<string, RgbaImage>();
  const texByFile = new Map<string, IrTexture>();
  const usedIds = new Set<string>();
  const findEntry = (name: string) => entries.find((e) => e.path === name) ?? entries.find((e) => base(e.path).toLowerCase() === base(name).toLowerCase());
  const addTexture = (file: string, role: IrTexture['role'], frames?: number, animated?: boolean): IrTexture | undefined => {
    const e = findEntry(file);
    if (!e) { diagnostics.push({ level: 'error', code: 'texture.missing', message: `Texture ${file} is referenced by metadata but is not in the package` }); return undefined; }
    const known = texByFile.get(e.path);
    if (known) return known;
    try {
      const { texture, image } = buildTexture(textureId(e.path, usedIds), e.path, e.data, role, frames, animated);
      textures.push(texture); images.set(texture.id, image); texByFile.set(e.path, texture);
      return texture;
    } catch (err) {
      diagnostics.push({ level: 'error', code: 'texture.decode', message: `${e.path} could not be decoded as PNG: ${(err as Error).message}` });
      return undefined;
    }
  };
  for (const g of metadata.geometrySources) if (g.texture) addTexture(g.texture, 'geometry', g.frames, g.animated);
  for (const t of metadata.textureSources) if (t.texture) addTexture(t.texture, t.useFaceUv ? 'face_layer' : 'body_layer', t.frames, t.animated);
  for (const e of byKind('texture')) {
    if (texByFile.has(e.path) || !e.path.toLowerCase().endsWith('.png')) continue;
    diagnostics.push({ level: 'info', code: 'texture.unreferenced', message: `${e.path} is not referenced by metadata; kept as an extra texture` });
    addTexture(e.path, 'geometry');
  }

  // ---- geometry ----
  const parsed = new Map<string, IrModel>();
  for (const e of byKind('geometry')) {
    const j = json(e);
    if (j === undefined) continue;
    for (const g of parseBedrockGeometry(j, e.path, diagnostics)) if (!parsed.has(g.identifier)) parsed.set(g.identifier, g.model);
  }
  const models: IrModel[] = [];
  const bind = (model: IrModel, tex: IrTexture | undefined, bodySize?: BodySize, armSize?: ArmSize) => {
    const v = guessVariant(model.identifier);
    model.bodySize = bodySize ?? v.bodySize;
    model.armSize = armSize ?? v.armSize;
    if (tex) {
      if (model.textureWidth && (model.textureWidth !== tex.frameWidth || model.textureHeight !== tex.frameHeight)) {
        diagnostics.push({ level: 'info', code: 'geometry.texture_size', message: `${model.identifier} declares ${model.textureWidth}x${model.textureHeight} but its texture frame is ${tex.frameWidth}x${tex.frameHeight}; UVs are read in texture pixels` });
      }
      model.textureId = tex.id; model.textureWidth = tex.frameWidth; model.textureHeight = tex.frameHeight;
      for (const b of model.bones) for (const c of b.cubes) for (const f of Object.values(c.faces)) if (f && !f.texture) f.texture = tex.id;
    } else {
      diagnostics.push({ level: 'warning', code: 'geometry.no_texture', message: `${model.identifier} has no texture` });
      model.textureWidth ||= 64; model.textureHeight ||= 64;
    }
    models.push(model);
  };
  const fallbackTex = () => textures.find((t) => t.role === 'geometry');
  for (const g of metadata.geometrySources) {
    const m = parsed.get(g.geometry);
    if (!m) { diagnostics.push({ level: 'error', code: 'geometry.missing', message: `Geometry ${g.geometry} is listed in metadata but not found in the package` }); continue; }
    if (models.includes(m)) continue;
    const e = g.texture ? findEntry(g.texture) : undefined;
    bind(m, (e && texByFile.get(e.path)) || fallbackTex(), g.bodySize, g.armSize);
  }
  for (const [id, m] of parsed) {
    if (models.includes(m)) continue;
    if (metadata.geometrySources.length) diagnostics.push({ level: 'info', code: 'geometry.unlisted', message: `Geometry ${id} is in the package but not listed in metadata; kept as an extra variant` });
    bind(m, fallbackTex());
  }

  // ---- animations ----
  const animations = byKind('animation').flatMap((e) => { const j = json(e); return j === undefined ? [] : parseBedrockAnimations(j, diagnostics, e.path); });
  for (const a of metadata.animationSources) {
    if (a.name && !animations.some((x) => x.name === a.name)) diagnostics.push({ level: 'error', code: 'animation.missing', message: `Animation ${a.name} is listed in metadata but not found in the package` });
  }

  // ---- variants ----
  const pick = (arm: ArmSize | undefined) => {
    const order: Array<BodySize | undefined> = ['medium', undefined, 'tall', 'small', 'smaller'];
    for (const bs of order) {
      const m = models.find((x) => x.bodySize === bs && (arm === 'slim' ? x.armSize === 'slim' : x.armSize !== 'slim'));
      if (m) return m;
    }
    return undefined;
  };
  const primary = pick('wide') ?? models[0];
  const slim = pick('slim');
  if (primary && models.length > 1 && primary.bodySize !== 'medium') {
    diagnostics.push({ level: 'warning', code: 'variant.no_medium', message: `No "medium" body-size variant; using ${primary.identifier} for the Java player` });
  }

  // ---- reconstruction from texture layers ----
  const faceTex = textures.filter((t) => t.role === 'face_layer');
  const bodyTex = textures.filter((t) => t.role === 'body_layer');
  for (const t of faceTex) {
    const bone = faceLayerBone(t, images.get(t.id)!);
    if (!bone) {
      diagnostics.push({ level: 'warning', code: 'texture.body_layer_unmapped', message: `${t.sourceFile} is a face layer with an unexpected ${t.frameWidth}x${t.frameHeight} frame; it could not be mapped onto the head` });
      continue;
    }
    if (models.length) {
      const targets = models.filter((m) => m.bodySize === undefined || m.bodySize === 'medium');
      for (const m of targets.length ? targets : [primary!]) m.bones.push(structuredClone(bone));
      diagnostics.push({ level: 'info', code: 'geometry.face_layer_added', message: `${t.sourceFile} paints the head in Bedrock; it was rebuilt as a head shell (reconstructed) on the medium variant(s)` });
    } else {
      let m = models.find((x) => x.provenance === 'reconstructed');
      if (!m) {
        m = { identifier: `geometry.reconstructed.${slugify(pieceName)}`, bodySize: 'medium', textureWidth: t.frameWidth, textureHeight: t.frameHeight, bones: [], textureId: t.id, provenance: 'reconstructed' };
        models.push(m);
      }
      m.bones.push(bone);
      diagnostics.push({ level: 'warning', code: 'geometry.reconstructed', message: `No source geometry: a head shell was reconstructed from ${t.sourceFile}. It approximates the painted skin layer and is not original geometry` });
    }
  }
  for (const t of bodyTex) {
    // Original geometry is the ground truth of what the piece IS: its bones say which limbs it decorates,
    // and its cubes already wrap those limbs. Rebuilding extra shells from the body-layer tile would add
    // phantom body parts (a waistband bleeding into the tile's torso row became a full torso box on
    // trousers; suit leg-tail paint became phantom legs), stretching the piece across the whole player.
    // The flat tile paint still reaches the worn armour layer through the equipment bake, which projects
    // body-layer tiles onto the sheet for exactly the limbs the slot renders.
    if (models.length) {
      diagnostics.push({
        level: 'info', code: 'texture.body_layer_kept',
        message: `${t.sourceFile} paints the player's body in Bedrock; the piece carries its shape in original geometry, so the skin paint ships only through the baked armour layer and the icon, not as extra reconstructed geometry`,
      });
      continue;
    }
    // Texture-only pieces (no geometry in the package): rebuild the painted zones as wearable shells.
    const allowed = BODY_LIMB_ZONES[metadata.pieceType];
    if (!allowed) {
      diagnostics.push({
        level: 'info', code: 'texture.body_layer_kept',
        message: `${t.sourceFile} paints the player's body in Bedrock; the ${metadata.pieceType} piece carries its look in geometry/textures, so the skin layer ships with the source only`,
      });
      continue;
    }
    // The tile art decides which limbs actually exist (Mojang labels trousers persona_dress, suit
    // jackets paint leg tails, ...) — so every limb zone is offered and empty ones build nothing.
    const zones: Array<'body' | 'arms' | 'legs'> = ['body', 'arms', 'legs'];
    const bones = bodyLayerBones(t, images.get(t.id)!, zones, new Set());
    if (!bones.length) {
      diagnostics.push({
        level: 'warning', code: 'texture.body_layer_unmapped',
        message: `${t.sourceFile} is a skin layer with an unexpected ${t.frameWidth}x${t.frameHeight} frame; it could not be mapped onto the body`,
      });
      continue;
    }
    let m = models.find((x) => x.provenance === 'reconstructed');
    if (!m) {
      m = { identifier: `geometry.reconstructed.${slugify(pieceName)}`, bodySize: 'medium', textureWidth: t.frameWidth, textureHeight: t.frameHeight, bones: [], textureId: t.id, provenance: 'reconstructed' };
      models.push(m);
    }
    m.bones.push(...bones);
    diagnostics.push({ level: 'warning', code: 'geometry.reconstructed', message: `No source geometry: body shells were reconstructed from ${t.sourceFile}. They reproduce the painted skin layer and are not original geometry` });
  }

  const content: PersonaCosmetic['content'] = parsed.size ? 'geometry' : textures.length ? 'texture_only' : animations.length ? 'animation_only' : 'empty';
  if (content === 'empty') diagnostics.push({ level: 'error', code: 'package.empty', message: 'The package has no geometry, textures or animations' });

  const first = models.find((m) => m.provenance === 'reconstructed' && !primary) ?? primary ?? models[0];
  const classification = classify(metadata, first, animations.length > 0, textures.map((t) => t.role));
  // Bedrock animates persona back pieces with its engine renderer (nothing in the package moves);
  // synthesise the ambient loop so the bbmodel export, previews and rigs carry the motion.
  const ambient = synthesizeAmbientAnimation({ id: slugify(displayName), sourceZip, sourceSha256, metadata, files, content, textures, models, animations, classification } as PersonaCosmetic, first);
  if (ambient) {
    animations.push(ambient);
    diagnostics.push({
      level: 'info', code: 'animation.synthesized',
      message: `Bedrock's persona renderer animates this piece (its package contains no animation file). A synthesised ambient loop (${ambient.length}s, ${Math.round(flapParams(first!, ambient.tracks[0].bone).amplitude)}° flap) was attached for the .bbmodel export, the on-player preview and ModelEngine-style rigs; worn Java item models cannot animate (vanilla limit), so the in-game worn item stays in its rest pose`,
    });
  }
  return {
    id: slugify(displayName), sourceZip, sourceSha256, metadata, files, content, textures, models, animations,
    primaryModelId: first?.identifier, slimModelId: slim && slim !== first ? slim.identifier : undefined,
    classification, attachment: autoAttachment(classification.category, first), diagnostics,
  };
}

export async function inspectPersonaZip(bytes: Uint8Array, sourceZip: string): Promise<PersonaCosmetic> {
  const entries = await readZip(bytes);
  return inspectPersonaEntries(entries, sourceZip, createHash('sha256').update(bytes).digest('hex'));
}

const looksLikePersona = (entries: ZipEntry[]) => entries.some((e) => !e.path.includes('/') && (e.path.toLowerCase().endsWith('.meta.json') || e.path === 'manifest.json' || /\.(geometry|geo|animation)\.json$/i.test(e.path)));

/**
 * Accepts either one persona ZIP or a bundle of persona ZIPs (possibly in folders). Every inner persona ZIP
 * becomes exactly one cosmetic; ids are made unique within the upload and against `existingIds`.
 */
export async function inspectUpload(bytes: Uint8Array, fileName: string, existingIds: Iterable<string> = []): Promise<InspectResult> {
  const result: InspectResult = { cosmetics: [], sources: new Map(), errors: [] };
  const taken = new Set(existingIds);
  const add = (c: PersonaCosmetic, src: Uint8Array) => {
    let id = c.id;
    for (let n = 2; taken.has(id); n++) id = `${c.id}_${n}`;
    taken.add(id); c.id = id;
    result.cosmetics.push(c);
    result.sources.set(id, src);
  };
  if (!isZip(bytes)) { result.errors.push({ file: fileName, error: 'Not a ZIP archive' }); return result; }
  let entries: ZipEntry[];
  try { entries = await readZip(bytes); } catch (e) { result.errors.push({ file: fileName, error: (e as Error).message }); return result; }
  if (looksLikePersona(entries)) {
    add(inspectPersonaEntries(entries, base(fileName), createHash('sha256').update(bytes).digest('hex')), bytes);
    return result;
  }
  const inner = entries.filter((e) => e.path.toLowerCase().endsWith('.zip') && !base(e.path).startsWith('._') && !e.path.startsWith('__MACOSX/'));
  if (!inner.length) {
    // A single persona stored inside one top-level folder.
    const tops = new Set(entries.map((e) => e.path.split('/')[0]));
    if (tops.size === 1 && entries.every((e) => e.path.includes('/'))) {
      const prefix = [...tops][0] + '/';
      const stripped = entries.map((e) => ({ path: e.path.slice(prefix.length), data: e.data }));
      if (looksLikePersona(stripped)) { add(inspectPersonaEntries(stripped, base(fileName), createHash('sha256').update(bytes).digest('hex')), bytes); return result; }
    }
    // A Java resource pack / ItemsAdder pack: each element-bearing model becomes one cosmetic.
    if (looksLikeJavaPack(entries)) {
      const sha = createHash('sha256').update(bytes).digest('hex');
      let parsed = 0;
      for (const c of inspectJavaPackEntries(entries, base(fileName), sha)) {
        parsed++;
        add(c, bytes);
      }
      if (!parsed) result.errors.push({ file: fileName, error: 'The Java pack has models and textures, but none of them could be converted (no element-bearing model with pack textures)' });
      return result;
    }
    result.errors.push({ file: fileName, error: 'No persona package found: expected *.meta.json / geometry / animation files, a bundle of persona ZIPs, or a Java resource pack (models + textures)' });
    return result;
  }
  for (const e of inner.sort((a, b) => a.path.localeCompare(b.path))) {
    try {
      if (!isZip(e.data)) throw new Error('Not a ZIP archive');
      const sub = await readZip(e.data);
      add(inspectPersonaEntries(sub, base(e.path), createHash('sha256').update(e.data).digest('hex')), e.data);
    } catch (err) {
      result.errors.push({ file: e.path, error: (err as Error).message });
    }
  }
  return result;
}

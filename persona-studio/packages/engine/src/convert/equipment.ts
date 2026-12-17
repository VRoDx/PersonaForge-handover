import type { FaceName, IrCube, IrModel, IrTexture, PersonaCosmetic } from '../ir/types.js';
import { FACE_NAMES } from '../ir/types.js';
import { decodePng, encodePng, newImage, type RgbaImage } from '../source/png.js';

/**
 * Java armour/equipment layers (Minecraft 1.21.4+).
 *
 * Persona limb pieces (shirts, trousers, boots, dresses, hoodies) follow limbs in Bedrock; Java cannot
 * attach 3D item models to limbs, but the 1.21.4 `minecraft:equippable` component with an `asset_id`
 * renders a flat "equipment layer" on the chest, legs and feet slots — the same medium vanilla armour
 * uses. The layer texture is the classic 64x32 armour sheet with one box region per part; the left arm
 * and left leg reuse the right limb's region mirrored, exactly like vanilla armour and player skins.
 * This baker projects the persona piece onto that sheet so the shirt is worn as a shirt, the trousers
 * as trousers and the boots as boots, each on its correct slot.
 */

export type EquipmentSlot = 'chest' | 'legs' | 'feet';

/** Box UV rectangles inside a 64x32 armour sheet, per rendered part (vanilla HumanoidArmorModel offsets). */
export const ARMOR_BOXES: Record<'head' | 'body' | 'arm' | 'leg', { u: number; v: number; dx: number; dy: number; dz: number }> = {
  head: { u: 0, v: 0, dx: 8, dy: 8, dz: 8 },
  body: { u: 16, v: 16, dx: 8, dy: 12, dz: 4 },
  arm: { u: 40, v: 16, dx: 4, dy: 12, dz: 4 },
  leg: { u: 0, v: 16, dx: 4, dy: 12, dz: 4 },
};

/** Standard box-UV face rectangle for a box at (u, v) sized (dx, dy, dz).
 *  Segment order matches the engine's `headBoxFaces` convention (validated in game):
 *  east | north | west | south across the strip, mirrored up/down on the top row. */
export function boxRect(box: { u: number; v: number; dx: number; dy: number; dz: number }, f: FaceName): [number, number, number, number] {
  const { u, v, dx, dy, dz } = box;
  switch (f) {
    case 'east': return [u, v + dz, u + dz, v + dz + dy];
    case 'north': return [u + dz, v + dz, u + dz + dx, v + dz + dy];
    case 'west': return [u + dz + dx, v + dz, u + dz + dx + dz, v + dz + dy];
    case 'south': return [u + dz + dx + dz, v + dz, u + 2 * dz + 2 * dx, v + dz + dy];
    case 'up': return [u + dz + dx, v + dz, u + dz, v];
    case 'down': return [u + dz + dx + dx, v, u + dz + dx, v + dz];
  }
}

/** Persona/skin box origins in the 64x64 per-frame skin layout (used by the legacy path only). */
const SKIN_BOXES: Record<string, { u: number; v: number }> = {
  body: { u: 16, v: 16 }, armRight: { u: 40, v: 16 }, legRight: { u: 0, v: 16 },
  bodyOverlay: { u: 16, v: 32 }, armRightOverlay: { u: 40, v: 32 }, legRightOverlay: { u: 0, v: 32 },
  armLeft: { u: 32, v: 48 }, legLeft: { u: 16, v: 48 },
  armLeftOverlay: { u: 48, v: 48 }, legLeftOverlay: { u: 0, v: 48 },
};

/**
 * Persona body-layer sheets: a 2x2 grid of 64x64 tiles (one per Bedrock body size), every tile carrying
 * the head-less skin layout shifted up one head row. Tile 0 layout (validated against trousers, jeans,
 * suit, shirt, tattoo and pyjama sources with 90-100% art coverage):
 *   row 1 (y 0..16):  armLeft(0,0)  body(16,0)  armRight(40,0)
 *   row 2 (y 16..32): armLeftOv(0,16) bodyOv(16,16) armRightOv(40,16)
 *   row 3 (y 32..48): legRight(16,32)  legLeft(32,32)
 *   row 4 (y 48..64): legRightOv(16,48) legLeftOv(32,48)
 */
export interface PersonaTileBox { u: number; v: number; dx: number; dy: number; dz: number; limb: 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft'; overlay: boolean }
export const PERSONA_TILE_BOXES: PersonaTileBox[] = [
  { u: 0, v: 0, dx: 4, dy: 12, dz: 4, limb: 'armLeft', overlay: false },
  { u: 16, v: 0, dx: 8, dy: 12, dz: 4, limb: 'body', overlay: false },
  { u: 40, v: 0, dx: 4, dy: 12, dz: 4, limb: 'armRight', overlay: false },
  { u: 0, v: 16, dx: 4, dy: 12, dz: 4, limb: 'armLeft', overlay: true },
  { u: 16, v: 16, dx: 8, dy: 12, dz: 4, limb: 'body', overlay: true },
  { u: 40, v: 16, dx: 4, dy: 12, dz: 4, limb: 'armRight', overlay: true },
  { u: 16, v: 32, dx: 4, dy: 12, dz: 4, limb: 'legRight', overlay: false },
  { u: 32, v: 32, dx: 4, dy: 12, dz: 4, limb: 'legLeft', overlay: false },
  { u: 16, v: 48, dx: 4, dy: 12, dz: 4, limb: 'legRight', overlay: true },
  { u: 32, v: 48, dx: 4, dy: 12, dz: 4, limb: 'legLeft', overlay: true },
];

/** Size of one body-size tile inside a body-layer frame: frames are exactly two tiles wide (128px+). */
export const personaTileSize = (frameWidth: number): number => (frameWidth >= 128 && frameWidth % 128 === 0 ? frameWidth / 2 : frameWidth);

export interface EquipmentPiece {
  slot: EquipmentSlot;
  /** Humanoid layer PNG (chest slot; also the boots sheet for the feet slot). */
  humanoid?: Uint8Array;
  /** Leggings layer PNG (legs slot). */
  humanoidLeggings?: Uint8Array;
  fromTexture: boolean;
  fromGeometry: boolean;
  animated: boolean;
  frameCount: number;
  warnings: string[];
}

/** Which armour limb a persona skeleton bone (or its geometry bone) paints onto. */
export const LIMB_OF_BONE: Record<string, 'head' | 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft'> = {
  head: 'head', helmet: 'head', hat: 'head',
  body: 'body', bodyArmor: 'body', belt: 'body', hip: 'body', waist: 'body',
  rightArm: 'armRight', rightArmArmor: 'armRight', rightSleeve: 'armRight', rightItem: 'armRight',
  leftArm: 'armLeft', leftArmArmor: 'armLeft', leftSleeve: 'armLeft', leftItem: 'armLeft',
  rightLeg: 'legRight', rightLegging: 'legRight', rightSock: 'legRight', rightBoot: 'legRight', rightPants: 'legRight',
  leftLeg: 'legLeft', leftLegging: 'legLeft', leftSock: 'legLeft', leftBoot: 'legLeft', leftPants: 'legLeft',
};

/** Cube count per player limb for a model — the ground truth for which armour slot a piece can wear. */
export function zoneCubesOf(model: IrModel | undefined): Record<string, number> {
  const zones: Record<string, number> = {};
  if (!model) return zones;
  for (const b of model.bones) {
    if (!b.cubes.length) continue;
    const limb = LIMB_OF_BONE[b.skeletonParent ?? ''] ?? LIMB_OF_BONE[b.name];
    if (limb) zones[limb] = (zones[limb] ?? 0) + b.cubes.length;
  }
  return zones;
}

/** Fuzzy limb detection for bone names the persona authors invent (coat_tail, shoulder_pad_1, ...). */
function fuzzyLimb(name: string): 'head' | 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft' | undefined {
  const n = name.toLowerCase();
  const left = /(^|[^a-z])l(eft)?([^a-z]|$)/.test(n) || /left/.test(n);
  const right = /(^|[^a-z])r(ight)?([^a-z]|$)/.test(n) || /right/.test(n);
  if (/hood|helmet|hat(?!e)|head|mask|crown|horn|ear|glasses|goggle/.test(n)) return 'head';
  if (/sleeve|arm|hand|glove|cuff|shoulder|bracer/.test(n)) return left ? 'armLeft' : right ? 'armRight' : undefined;
  if (/leg|pant|trouser|jean|sock|boot|shoe|knee|thigh/.test(n)) return left ? 'legLeft' : right ? 'legRight' : undefined;
  if (/body|torso|coat|jacket|shirt|vest|chest|belt|hip|waist|dress|skirt|suit|armor|armour|apron|cape/.test(n)) return 'body';
  return undefined;
}

/**
 * Resolves which armour limb a bone paints onto: exact canonical name, then the skeleton-parent chain,
 * then a fuzzy name match, and finally the bone's own name. `undefined` lets the caller fall back to
 * the cube's position on the player body, so decorative sub-bones never get silently dropped.
 */
export function resolveLimb(b: { name: string; skeletonParent?: string }, bones: Map<string, { name: string; skeletonParent?: string }>): 'head' | 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft' | undefined {
  const chain: string[] = [b.name];
  let cur = b.skeletonParent;
  for (let i = 0; cur && i < 16; i++) {
    chain.push(cur);
    const hit = LIMB_OF_BONE[cur];
    if (hit) return hit;
    cur = bones.get(cur)?.skeletonParent;
  }
  for (const n of chain) {
    const hit = LIMB_OF_BONE[n] ?? fuzzyLimb(n);
    if (hit) return hit;
  }
  return undefined;
}

/** Persona skeleton bone (or geometry bone) → body limb it paints onto (see LIMB_OF_BONE). */
const armourBoxOf = (limb: string): 'head' | 'body' | 'arm' | 'leg' =>
  limb === 'head' ? 'head' : limb === 'body' ? 'body' : limb.startsWith('arm') ? 'arm' : 'leg';
const isLeft = (limb: string) => limb === 'armLeft' || limb === 'legLeft';

const hasPixels = (img: RgbaImage, x0: number, y0: number, w: number, h: number): boolean => {
  for (let y = Math.max(0, y0); y < Math.min(img.height, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(img.width, x0 + w); x++) if (img.data[(y * img.width + x) * 4 + 3] > 0) return true;
  return false;
};

interface Patch { w: number; h: number; px: Uint8ClampedArray }

/** Samples a UV rect (texel space, mirrored rects normalised) into a patch, no orientation changes. */
function samplePatch(img: RgbaImage, uv: [number, number, number, number]): Patch {
  let [x0, y0, x1, y1] = uv;
  const w = Math.max(1, Math.round(Math.abs(x1 - x0))), h = Math.max(1, Math.round(Math.abs(y1 - y0)));
  const px = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sx = Math.min(img.width - 1, Math.max(0, Math.round(x0 + (i * (x1 - x0)) / w)));
    const sy = Math.min(img.height - 1, Math.max(0, Math.round(y0 + (j * (y1 - y0)) / h)));
    const s = (sy * img.width + sx) * 4, d = (j * w + i) * 4;
    px[d] = img.data[s]; px[d + 1] = img.data[s + 1]; px[d + 2] = img.data[s + 2]; px[d + 3] = img.data[s + 3];
  }
  return { w, h, px };
}

function flipX(p: Patch): Patch {
  const out = new Uint8ClampedArray(p.px.length);
  for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) {
    const s = (j * p.w + i) * 4, d = (j * p.w + (p.w - 1 - i)) * 4;
    out[d] = p.px[s]; out[d + 1] = p.px[s + 1]; out[d + 2] = p.px[s + 2]; out[d + 3] = p.px[s + 3];
  }
  return { w: p.w, h: p.h, px: out };
}

function flipY(p: Patch): Patch {
  const out = new Uint8ClampedArray(p.px.length);
  for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) {
    const s = (j * p.w + i) * 4, d = ((p.h - 1 - j) * p.w + i) * 4;
    out[d] = p.px[s]; out[d + 1] = p.px[s + 1]; out[d + 2] = p.px[s + 2]; out[d + 3] = p.px[s + 3];
  }
  return { w: p.w, h: p.h, px: out };
}

/** Scales a 64-space rect into a texture whose frame is k texels per skin pixel. */
const scaleRect = (r: [number, number, number, number], k: number): [number, number, number, number] =>
  k === 1 ? r : [r[0] * k, r[1] * k, r[2] * k, r[3] * k];

/** Stretches a patch onto a target rect; transparent source pixels keep what is underneath. */
function paintRect(dst: RgbaImage, rect: [number, number, number, number], patch: Patch): void {
  const [x0, y0, x1, y1] = rect;
  const w = Math.max(1, Math.round(Math.abs(x1 - x0))), h = Math.max(1, Math.round(Math.abs(y1 - y0)));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sx = Math.min(patch.w - 1, Math.floor((i * patch.w) / w)), sy = Math.min(patch.h - 1, Math.floor((j * patch.h) / h));
    const s = (sy * patch.w + sx) * 4;
    if (patch.px[s + 3] === 0) continue;
    const x = Math.round(Math.min(x0, x1)) + i, y = Math.round(Math.min(y0, y1)) + j;
    if (x < 0 || y < 0 || x >= dst.width || y >= dst.height) continue;
    const d = (y * dst.width + x) * 4;
    dst.data[d] = patch.px[s]; dst.data[d + 1] = patch.px[s + 1]; dst.data[d + 2] = patch.px[s + 2]; dst.data[d + 3] = patch.px[s + 3];
  }
}

/** Frame 0 of a (possibly animated) texture sheet. */
function frame0(img: RgbaImage, t: IrTexture): RgbaImage {
  if (t.frameCount <= 1) return img;
  return { width: t.frameWidth, height: t.frameHeight, data: img.data.subarray(0, t.frameWidth * t.frameHeight * 4) };
}

/** Paints one limb's box faces from a persona body-layer tile into an armour sheet (base before overlay, left before right). */
function paintTileBox(dst: RgbaImage, tile: RgbaImage, k: number, box: PersonaTileBox): void {
  for (const f of FACE_NAMES) {
    const patch = samplePatch(tile, scaleRect(boxRect({ u: box.u, v: box.v, dx: box.dx, dy: box.dy, dz: box.dz }, f), k));
    paintRect(dst, boxRect(ARMOR_BOXES[armourBoxOf(box.limb)], f), patch);
  }
}

/** Paints the persona body-layer tile regions of the given limbs into both armour sheets. */
function paintPersonaTile(dst: RgbaImage, tile: RgbaImage, k: number, limbs: Array<'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft'>): boolean {
  // Limb order matters: the armour sheet has ONE arm/leg box shared by both sides — the right side is
  // painted last so it wins, matching vanilla's convention of mirroring the right box for the left limb.
  const order: Array<'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft'> = ['body', 'armLeft', 'armRight', 'legLeft', 'legRight'];
  let any = false;
  for (const limb of order) {
    if (!limbs.includes(limb)) continue;
    for (const box of PERSONA_TILE_BOXES.filter((b) => b.limb === limb)) {
      paintTileBox(dst, tile, k, box);
      any = true;
    }
  }
  return any;
}

/** Rotates a patch by 90° steps (persona UV rotations). */
function rotatePatch(p: Patch, quarterTurns: number): Patch {
  let out = p;
  for (let i = 0; i < ((quarterTurns % 4) + 4) % 4; i++) {
    const rot = new Uint8ClampedArray(out.px.length);
    for (let j = 0; j < out.h; j++) for (let i2 = 0; i2 < out.w; i2++) {
      const s = (j * out.w + i2) * 4, d = (i2 * out.h + (out.h - 1 - j)) * 4;
      rot[d] = out.px[s]; rot[d + 1] = out.px[s + 1]; rot[d + 2] = out.px[s + 2]; rot[d + 3] = out.px[s + 3];
    }
    out = { w: out.h, h: out.w, px: rot };
  }
  return out;
}

/** Persona/skin player-space box of each armour limb (right limbs sit at negative x, front = -z). */
const LIMB_IR: Record<'head' | 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft', { min: [number, number, number]; max: [number, number, number] }> = {
  head: { min: [-4, 24, -4], max: [4, 32, 4] },
  body: { min: [-4, 12, -2], max: [4, 24, 2] },
  armRight: { min: [-8, 12, -2], max: [-4, 24, 2] },
  armLeft: { min: [4, 12, -2], max: [8, 24, 2] },
  legRight: { min: [-4, 0, -2], max: [0, 12, 2] },
  legLeft: { min: [0, 0, -2], max: [4, 12, 2] },
};

const EPS = 0.01;

/**
 * Paints a geometry cube's faces onto the armour box of the limb it wraps, POSITION-ACCURATELY.
 *
 * Each face is projected onto the limb's box region only where the cube actually lies: a boot foot
 * (2 px tall) lands on the bottom rows of the leg box instead of being stretched over all 12 rows,
 * a hand tattoo lands on the hand area of the arm box. A face is painted only when it is visible
 * from outside the limb volume (its plane sits on or beyond the limb surface along its normal) and
 * its span actually overlaps the limb box along both in-plane axes — otherwise it was occluded in
 * the source and painting it would smear art over the worn layer. Faces sticking out past the limb
 * (toes, brims) clamp to the limb box; a span that merely touches the box edge keeps a 1 px strip.
 * `samplePatch` yields the content as Bedrock displays it; the armour sheet's left-limb region is
 * rendered mirrored by the client, so left limbs are mapped through mirrored x (and east/west face
 * swap) with the patch flipped to compensate. Per-face UV rotations are applied before painting.
 */
function paintCube(dst: RgbaImage, cube: IrCube, limb: string, tex: RgbaImage): void {
  const armourBox = ARMOR_BOXES[armourBoxOf(limb)];
  const ir = LIMB_IR[limb as keyof typeof LIMB_IR];
  if (!armourBox || !ir) return;
  const left = isLeft(limb);
  const [L0, L1] = [ir.min, ir.max];
  // Left limbs are sampled mirrored by the client: fold them into the right limb's space.
  const fx = (p: number) => (left ? -p : p);
  const cFrom: [number, number, number] = [fx(cube.from[0]), cube.from[1], cube.from[2]];
  const cTo: [number, number, number] = [fx(cube.to[0]), cube.to[1], cube.to[2]];
  for (const [f, face] of Object.entries(cube.faces) as Array<[FaceName, NonNullable<IrCube['faces'][FaceName]>]>) {
    if (!face) continue;
    // Face name after the left-limb fold (x mirror swaps east and west).
    const ef: FaceName = left ? (f === 'east' ? 'west' : f === 'west' ? 'east' : f) : f;
    let visible = false, plane = 0;
    switch (ef) {
      case 'north': plane = cFrom[2]; visible = plane <= L0[2] + EPS; break;
      case 'south': plane = cTo[2]; visible = plane >= L1[2] - EPS; break;
      case 'east': plane = cTo[0]; visible = plane >= L1[0] - EPS; break;
      case 'west': plane = cFrom[0]; visible = plane <= L0[0] + EPS; break;
      case 'up': plane = cTo[1]; visible = plane >= L1[1] - EPS; break;
      case 'down': plane = cFrom[1]; visible = plane <= L0[1] + EPS; break;
    }
    if (!visible) continue;
    // In-plane axes of the face and the cube's span on them (A = horizontal, B = vertical).
    let aAxis = 0, bAxis = 1;
    if (ef === 'east' || ef === 'west') { aAxis = 2; bAxis = 1; }
    else if (ef === 'up' || ef === 'down') { aAxis = 0; bAxis = 2; }
    let a0 = Math.max(cFrom[aAxis], L0[aAxis]), a1 = Math.min(cTo[aAxis], L1[aAxis]);
    let b0 = Math.max(cFrom[bAxis], L0[bAxis]), b1 = Math.min(cTo[bAxis], L1[bAxis]);
    if (cTo[aAxis] < L0[aAxis] || cFrom[aAxis] > L1[aAxis]) continue; // disjoint from the limb: occluded elsewhere
    if (cTo[bAxis] < L0[bAxis] || cFrom[bAxis] > L1[bAxis]) continue;
    if (a1 - a0 < 1e-6) { a0 = Math.min(Math.max(a0, L0[aAxis]), L1[aAxis] - 1); a1 = a0 + 1; }
    if (b1 - b0 < 1e-6) { b0 = Math.min(Math.max(b0, L0[bAxis]), L1[bAxis] - 1); b1 = b0 + 1; }
    const rect = boxRect(armourBox, ef);
    // Map a span onto the face rect: u(p) = rx0 + (rx1-rx0) * fracTL(p), per the client's corner order.
    const frac = (axis: 0 | 1 | 2, p: number, fromTLMax: boolean) =>
      fromTLMax ? (L1[axis] - p) / (L1[axis] - L0[axis]) : (p - L0[axis]) / (L1[axis] - L0[axis]);
    let aFromTLMax: boolean, bFromTLMax: boolean;
    switch (ef) {
      case 'north': aFromTLMax = true; bFromTLMax = true; break;   // TL = (maxX, maxY)
      case 'south': aFromTLMax = false; bFromTLMax = true; break;  // TL = (minX, maxY)
      case 'east': aFromTLMax = true; bFromTLMax = true; break;    // TL = (maxZ, maxY)
      case 'west': aFromTLMax = false; bFromTLMax = true; break;   // TL = (minZ, maxY)
      case 'up': aFromTLMax = false; bFromTLMax = false; break;    // TL = (minX, minZ)
      case 'down': aFromTLMax = false; bFromTLMax = true; break;   // TL = (minX, maxZ)
    }
    const u0 = rect[0] + (rect[2] - rect[0]) * frac(aAxis as 0 | 1 | 2, a0, aFromTLMax);
    const u1 = rect[0] + (rect[2] - rect[0]) * frac(aAxis as 0 | 1 | 2, a1, aFromTLMax);
    const v0 = rect[1] + (rect[3] - rect[1]) * frac(bAxis as 0 | 1 | 2, b0, bFromTLMax);
    const v1 = rect[1] + (rect[3] - rect[1]) * frac(bAxis as 0 | 1 | 2, b1, bFromTLMax);
    let patch = samplePatch(tex, face.uv);
    if (face.rotation) patch = rotatePatch(patch, Math.round(face.rotation / 90));
    if (face.uv[3] < face.uv[1]) patch = flipY(patch);
    if (left) patch = flipX(patch);
    paintRect(dst, [u0, v0, u1, v1], patch);
  }
}

/**
 * Chooses the equipment slot from the limbs the model actually paints (zone cubes = ground truth),
 * falling back to the reconciled classification and then the metadata piece type.
 */
export function equipmentSlotFor(cos: PersonaCosmetic, model?: IrModel): EquipmentSlot | null {
  const zones = zoneCubesOf(model);
  const arms = (zones.armRight ?? 0) + (zones.armLeft ?? 0);
  const legs = (zones.legRight ?? 0) + (zones.legLeft ?? 0);
  const t = cos.metadata.pieceType;
  if (t === 'persona_feet') return 'feet';
  if (arms && legs) return arms >= legs ? 'chest' : 'legs';
  if (arms) return 'chest';
  if (legs) return 'legs';
  const c = cos.classification.category;
  if (c === 'legs') return 'legs';
  if (c === 'feet') return 'feet';
  if (c === 'body' || c === 'arms') return 'chest';
  if (t === 'persona_bottom' || t === 'persona_legs' || t === 'persona_high_pants') return 'legs';
  if (t === 'persona_top' || t === 'persona_dress' || t === 'persona_outerwear' || t === 'persona_hood' || t === 'persona_arms' || t === 'persona_hand') return 'chest';
  return null;
}

export interface BakeEquipmentOptions {
  /** Force the slot instead of deriving it (used by split companions). */
  slot?: EquipmentSlot;
  /** Restrict the painted limbs (used by split companions, e.g. legs-only). */
  limbs?: Array<'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft'>;
}

/**
 * Projects a persona piece onto the Java armour sheets. Body-layer tiles and geometry cubes are
 * painted into the limb box regions of 64x32 sheets: chest (humanoid), legs (humanoid_leggings) and
 * boots (the humanoid sheet's leg region). Animated sheets bake frame 0 — entity textures cannot
 * animate in vanilla Java — while the 3D display model and inventory preview keep the full animation.
 */
export function bakeEquipment(cos: PersonaCosmetic, model: IrModel | undefined, opts: BakeEquipmentOptions = {}): EquipmentPiece | null {
  const slot = opts.slot ?? equipmentSlotFor(cos, model);
  if (!slot) return null;
  const warnings: string[] = [];
  const humanoid = newImage(64, 32);
  const leggings = newImage(64, 32);
  const bodyLayerTex = cos.textures.find((t) => t.role === 'body_layer');
  const geoTex = cos.textures.find((t) => t.id === model?.textureId) ?? cos.textures.find((t) => t.role === 'geometry');
  let fromTexture = false, fromGeometry = false;

  // Which limbs this slot actually renders; other regions are skipped so stray
  // skin-layer art cannot bleed onto the sheet.
  const slotLimbs: Array<'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft'> = opts.limbs
    ?? (slot === 'chest'
      ? ['body', 'armRight', 'armLeft']
      : slot === 'legs'
        ? ['body', 'legRight', 'legLeft']
        : ['legRight', 'legLeft']);

  if (bodyLayerTex) {
    try {
      const sheet = decodePng(bodyLayerTex.png);
      const frame = frame0(sheet, bodyLayerTex);
      const tileW = personaTileSize(bodyLayerTex.frameWidth);
      const k = tileW / 64;
      if (!Number.isInteger(k) || k < 1 || frame.height < 64 * k || frame.width < tileW) {
        warnings.push(`body layer ${bodyLayerTex.sourceFile} has an unexpected ${bodyLayerTex.frameWidth}x${bodyLayerTex.frameHeight} frame; it was not mapped onto the armour sheet`);
      } else {
        // Tile 0 = the primary body size. The tile carries the head-less skin layout (see PERSONA_TILE_BOXES).
        // The frame is row-major over its FULL width, so the left tile must be copied row by row —
        // a flat subarray of the first tileW*64*k pixels would grab the frame's top rows instead of
        // its left columns and the tile art (the real garment paint) would silently never land.
        const tile: RgbaImage = { width: tileW, height: 64 * k, data: new Uint8Array(tileW * 64 * k * 4) };
        for (let y = 0; y < 64 * k; y++) {
          const rowStart = y * frame.width * 4;
          tile.data.set(frame.data.subarray(rowStart, rowStart + tileW * 4), y * tileW * 4);
        }
        // Both sheets get every limb: the slot decides which sheet ships, and the body region
        // exists on both the humanoid and the leggings sheets.
        paintPersonaTile(humanoid, tile, k, slotLimbs);
        paintPersonaTile(leggings, tile, k, slotLimbs);
        fromTexture = true;
      }
    } catch (e) {
      warnings.push(`body layer ${bodyLayerTex.sourceFile} could not be decoded: ${(e as Error).message}`);
    }
  }

  if (model && geoTex) {
    let tex: RgbaImage;
    try {
      tex = frame0(decodePng(geoTex.png), geoTex);
    } catch (e) {
      warnings.push(`texture ${geoTex.sourceFile} could not be decoded: ${(e as Error).message}`);
      tex = newImage(4, 4);
    }
    const boneMap = new Map(model.bones.map((b) => [b.name, { name: b.name, skeletonParent: b.skeletonParent }]));
    const cubes: Array<{ cube: IrCube; limb: string }> = [];
    const unmapped: string[] = [];
    for (const b of model.bones) {
      if (!b.cubes.length) continue;
      let limb = resolveLimb(b, boneMap);
      if (limb && !slotLimbs.includes(limb as 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft')) {
        // This bone belongs to another slot's limb (e.g. a head bone on a legs piece); it is
        // deliberately not painted here, the slot's own piece carries it after the split.
        limb = undefined;
      }
      for (const c of b.cubes) {
        let target = limb;
        if (!target) {
          // Position fallback: place the cube on the player limb it actually wraps, so decorative
          // sub-bones (coat tails, straps, buttons) land on the right limb instead of being dropped.
          // Right limbs sit at negative x in persona space, so cx < 0 is the RIGHT side.
          const cx = (c.from[0] + c.to[0]) / 2, cy = (c.from[1] + c.to[1]) / 2;
          if (cy < 12) target = cx < 0 ? 'legRight' : 'legLeft';
          else if (cy < 24) target = Math.abs(cx) > 4.5 ? (cx < 0 ? 'armRight' : 'armLeft') : 'body';
          else target = 'head';
          if (!slotLimbs.includes(target as 'body' | 'armRight' | 'armLeft' | 'legRight' | 'legLeft')) {
            unmapped.push(b.name);
            continue;
          }
        }
        cubes.push({ cube: c, limb: target });
      }
    }
    cubes.sort((a, b) => a.cube.inflate - b.cube.inflate);
    for (const { cube, limb } of cubes) {
      paintCube(humanoid, cube, limb, tex);
      paintCube(leggings, cube, limb, tex);
    }
    fromGeometry = cubes.length > 0;
    if (unmapped.length) {
      warnings.push(`Parts hanging off bones this slot cannot render (${[...new Set(unmapped)].join(', ')}) were not painted onto the armour layer; they stay on the 3D display model.`);
    }
    if (model.bones.some((b) => b.cubes.some((c) => c.rotation.some((v) => Math.abs(v) > 1e-6)))) {
      warnings.push('Rotated 3D parts (skirt flaps, straps) are projected flat onto the armour layer; the 3D display model keeps their shape when the item is held or shown.');
    }
  } else if (!fromTexture) {
    return null;
  }

  const used = (img: RgbaImage) => img.data.some((v, i) => i % 4 === 3 && v > 0);
  const piece: EquipmentPiece = {
    slot,
    humanoid: used(humanoid) ? encodePng(humanoid) : undefined,
    humanoidLeggings: used(leggings) ? encodePng(leggings) : undefined,
    fromTexture, fromGeometry,
    animated: Math.max(bodyLayerTex?.frameCount ?? 1, geoTex?.frameCount ?? 1) > 1,
    frameCount: Math.max(bodyLayerTex?.frameCount ?? 1, geoTex?.frameCount ?? 1),
    warnings,
  };
  if (slot === 'chest' && !piece.humanoid && piece.humanoidLeggings) { piece.humanoid = piece.humanoidLeggings; }
  if (slot === 'legs' && !piece.humanoidLeggings && piece.humanoid) { piece.humanoidLeggings = piece.humanoid; }
  if (slot === 'feet' && !piece.humanoid && piece.humanoidLeggings) { piece.humanoid = piece.humanoidLeggings; }
  if (!piece.humanoid && !piece.humanoidLeggings) return null;
  if (slot === 'legs') piece.humanoid = undefined;
  if (slot !== 'legs') piece.humanoidLeggings = undefined;
  if (piece.animated) {
    warnings.push(`The source texture animates ${piece.frameCount} frames; Java armour layers cannot animate, so the worn layer shows frame 0. The 3D display model and the site preview keep the full animation.`);
  }
  return piece;
}

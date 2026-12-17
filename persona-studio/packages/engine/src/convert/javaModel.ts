import type { Diagnostic, FaceName, IrCube, IrFace, IrModel, IrTexture, Vec3 } from '../ir/types.js';
import { FACE_NAMES } from '../ir/types.js';
import { IDENTITY, add, apply, eulerZYX, maxAbsDiff, mul, mulS, rotAxis, round, sub, transpose, type Mat3 } from '../math/mat.js';

export type RotationMode = 'legacy_22_5' | 'single_axis_free' | 'multi_axis';

/** Element rotation rules by client version (1.21.6 freed the angle, 1.21.11 added x/y/z rotation). */
export function rotationModeFor(mc: string): RotationMode {
  const [maj, min, patch] = mc.split('.').map((n) => parseInt(n, 10) || 0);
  if (maj > 1 || (maj === 1 && min >= 22)) return 'multi_axis'; // 26.x and later year-based versions
  if (maj === 1 && min === 21 && patch >= 11) return 'multi_axis';
  if (maj === 1 && min === 21 && patch >= 6) return 'single_axis_free';
  return 'legacy_22_5';
}

/*
 * Placement constants, read from the vanilla client (1.21.4 and 26.3 agree; see docs/RESEARCH_REPORT.md):
 *  - LivingEntityRenderer draws the player at 0.9375 scale with the model origin 1.501 blocks up.
 *  - CustomHeadLayer.translateToHead: translate(0,-0.25,0), rotY(180), scale(0.625,-0.625,-0.625) at the neck pivot,
 *    which leaves the item frame aligned with the player frame (north = front, +X = right, +Y = up).
 *  - ItemTransform.apply: translate(t/16) · rotationXYZ · scale · translate(-0.5), so translation is not scaled.
 * All "px" are player-model pixels (neck pivot at y = 24), i.e. before the 0.9375 render scale.
 */
export const PLAYER_NECK_Y = 24;
/** Player px per model unit (and per display translation unit) for an item in the player's head slot. */
export const HEAD_PX_PER_UNIT = 0.625;

/** Where the item model is rendered from. */
export type Anchor =
  | { kind: 'player_head'; neckY: number; offset: Vec3; rotation: Vec3; scale: number }
  | { kind: 'display'; offset: Vec3; rotation: Vec3; scale: number };

export interface JavaElement {
  name?: string;
  from: Vec3;
  to: Vec3;
  rotation?: { angle: number; axis: 'x' | 'y' | 'z'; origin: Vec3 } | { x: number; y: number; z: number; origin: Vec3 };
  faces: Partial<Record<FaceName, { uv: [number, number, number, number]; texture: string; rotation?: number }>>;
}
export interface DisplayTransform { rotation?: Vec3; translation?: Vec3; scale?: Vec3 }
export interface JavaModel {
  credit: string;
  texture_size: [number, number];
  textures: Record<string, string>;
  elements: JavaElement[];
  display: Record<string, DisplayTransform>;
}
export interface JavaStats { elements: number; exactRotations: number; approximatedRotations: number; maxRotationErrorPx: number; droppedFaces: number }
export interface JavaModelResult {
  model: JavaModel;
  stats: JavaStats;
  diagnostics: Diagnostic[];
  /** IR point mapped to model centre (8,8,8) and model units per IR px, for validation and previews. */
  centre: Vec3;
  unitsPerPx: number;
}

export interface JavaModelOptions {
  mcVersion: string;
  anchor: Anchor;
  textures: IrTexture[];
  texturePath: (t: IrTexture) => string;
  includeBone?: (name: string, skeletonParent?: string) => boolean;
  /** Pivot of the user rotation/scale in IR px. */
  pivot?: Vec3;
}

// ---------- cube orientation helpers ----------

/** The 24 proper rotations of a cube (signed permutation matrices with determinant +1). */
const CUBE_ROTATIONS: Mat3[] = (() => {
  const out: Mat3[] = [];
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const p of perms) for (let s = 0; s < 8; s++) {
    const m: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let r = 0; r < 3; r++) m[r * 3 + p[r]] = s & (1 << r) ? -1 : 1;
    const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    if (det > 0) out.push(m);
  }
  // identity first so that unrotated remaps are preferred
  return out.sort((a, b) => maxAbsDiff(a, IDENTITY) - maxAbsDiff(b, IDENTITY));
})();

const NORMAL: Record<FaceName, Vec3> = { north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };

/** Face corners [TL, TR, BR, BL] as seen from outside, matching Java/Blockbench UV orientation. */
export function faceCorners(f: FaceName, a: Vec3, b: Vec3): [Vec3, Vec3, Vec3, Vec3] {
  const [x0, y0, z0] = a;
  const [x1, y1, z1] = b;
  switch (f) {
    case 'north': return [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]];
    case 'south': return [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]];
    case 'east': return [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]];
    case 'west': return [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]];
    case 'up': return [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    case 'down': return [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]];
  }
}

const UNIT_A: Vec3 = [-1, -1, -1], UNIT_B: Vec3 = [1, 1, 1];
const same = (a: Vec3, b: Vec3) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;

/** For a cube rotation P: which face each face becomes, and by how many quarter turns its UV shifts. */
function faceRemap(P: Mat3): Record<FaceName, { to: FaceName; shift: number }> {
  const out = {} as Record<FaceName, { to: FaceName; shift: number }>;
  for (const f of FACE_NAMES) {
    const n = apply(P, NORMAL[f]);
    const to = FACE_NAMES.find((g) => same(NORMAL[g], n))!;
    const src = faceCorners(f, UNIT_A, UNIT_B).map((c) => apply(P, c));
    const dst = faceCorners(to, UNIT_A, UNIT_B);
    let shift = 0;
    for (let j = 0; j < 4; j++) if (same(src[0], dst[j])) shift = j;
    out[f] = { to, shift };
  }
  return out;
}
const REMAPS = CUBE_ROTATIONS.map(faceRemap);

interface Decomp { perm: number; axis: 0 | 1 | 2; angle: number; error: number }

/** Finds P (cube rotation) and a single-axis angle such that R ≈ Raxis(angle) · P under the mode's angle rules. */
function decompose(R: Mat3, mode: RotationMode, corners: Vec3[]): Decomp {
  let best: Decomp | null = null;
  for (let pi = 0; pi < CUBE_ROTATIONS.length; pi++) {
    const P = CUBE_ROTATIONS[pi];
    const Q = mul(R, transpose(P));
    for (const axis of [0, 1, 2] as const) {
      // angle of Q about `axis`, read from the 2x2 block of the other two axes
      const a = (axis + 1) % 3, b = (axis + 2) % 3;
      let angle = (Math.atan2(Q[b * 3 + a] - Q[a * 3 + b], Q[a * 3 + a] + Q[b * 3 + b]) * 180) / Math.PI;
      if (mode === 'legacy_22_5') angle = Math.max(-45, Math.min(45, Math.round(angle / 22.5) * 22.5));
      else angle = Math.max(-45, Math.min(45, angle));
      const approx = mul(rotAxis(axis, angle), P);
      // worst displacement of a box corner (relative to the rotation origin)
      let error = 0;
      if (maxAbsDiff(approx, R) >= 1e-6) {
        const D = approx.map((v, i) => v - R[i]) as Mat3;
        for (const c of corners) { const e = apply(D, c); error = Math.max(error, Math.hypot(e[0], e[1], e[2])); }
      }
      if (!best || error < best.error - 1e-9 || (Math.abs(error - best.error) <= 1e-9 && Math.abs(angle) < Math.abs(best.angle) - 1e-9)) best = { perm: pi, axis, angle, error };
      if (best.error === 0 && best.perm === 0 && Math.abs(best.angle) < 1e-9) return best;
    }
  }
  return best!;
}

/** Decomposes a rotation matrix into ItemTransform's rotationXYZ angles (R = Rx · Ry · Rz), degrees. */
export function toDisplayRotation(m: Mat3): Vec3 {
  const D = 180 / Math.PI;
  const sy = m[2];
  if (Math.abs(sy) < 0.9999999) return [Math.atan2(-m[5], m[8]) * D, Math.asin(sy) * D, Math.atan2(-m[1], m[0]) * D];
  return [Math.atan2(m[7], m[4]) * D, sy > 0 ? 90 : -90, 0];
}
/** Matrix of an ItemTransform rotation (rotationXYZ = Rx · Ry · Rz). */
export function displayRotationMatrix(r: Vec3): Mat3 { return mul(rotAxis(0, r[0]), mul(rotAxis(1, r[1]), rotAxis(2, r[2]))); }

const AXIS_NAME = ['x', 'y', 'z'] as const;
const r4 = (v: number) => round(v, 4);
const v4 = (v: Vec3): Vec3 => [r4(v[0]), r4(v[1]), r4(v[2])];

/** Cube box with inflate applied. A negative inflate cannot turn a box inside out: it collapses to a plane. */
export function inflatedBox(c: IrCube): [Vec3, Vec3] {
  const from: Vec3 = [0, 0, 0], to: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    from[i] = c.from[i] - c.inflate; to[i] = c.to[i] + c.inflate;
    if (from[i] > to[i]) from[i] = to[i] = (c.from[i] + c.to[i]) / 2;
  }
  return [from, to];
}

/** Converts an IR model into a Java item model positioned for the given anchor. */
export function buildJavaModel(model: IrModel, opts: JavaModelOptions): JavaModelResult {
  const diagnostics: Diagnostic[] = [];
  const mode = rotationModeFor(opts.mcVersion);
  const { anchor } = opts;
  // Gather cubes in IR space (bones in persona pieces carry no rotation; if they did, fold it in).
  const cubes: Array<{ c: IrCube; R: Mat3; origin: Vec3 }> = [];
  let nested = 0;
  const byId = new Map(model.bones.map((b) => [b.name, b]));
  for (const b of model.bones) {
    if (opts.includeBone && !opts.includeBone(b.name, b.skeletonParent)) continue;
    // Accumulate rotations of this bone and its in-file ancestors.
    const chain: Array<{ R: Mat3; pivot: Vec3 }> = [];
    for (let cur: typeof b | undefined = b, guard = 0; cur && guard < 32; cur = cur.parent ? byId.get(cur.parent) : undefined, guard++) {
      if (cur.rotation.some((v) => Math.abs(v) > 1e-6)) chain.push({ R: eulerZYX(cur.rotation), pivot: cur.pivot });
    }
    for (const c of b.cubes) {
      let R = eulerZYX(c.rotation);
      let origin = c.origin;
      let shift: Vec3 = [0, 0, 0];
      for (const link of chain) {
        // Rb(Rc(x - o) + o - p) + p == (Rb·Rc)(x - o) + o', with o' = Rb(o - p) + p: same box, moved origin.
        const moved = add(apply(link.R, sub(origin, link.pivot)), link.pivot);
        shift = add(shift, sub(moved, origin));
        origin = moved;
        R = mul(link.R, R);
      }
      if (chain.length) {
        nested++;
        cubes.push({ c: { ...c, from: add(c.from, shift), to: add(c.to, shift) }, R, origin });
      } else cubes.push({ c, R, origin });
    }
  }
  if (nested) diagnostics.push({ level: 'info', code: 'java.nested_rotation', message: `${nested} cube(s) sit under rotated bones; bone rotations were folded into the cubes` });

  const stats: JavaStats = { elements: 0, exactRotations: 0, approximatedRotations: 0, maxRotationErrorPx: 0, droppedFaces: 0 };
  const texIndex = new Map<string, number>();
  const textures: Record<string, string> = {};
  const texById = new Map(opts.textures.map((t) => [t.id, t]));
  const texKey = (id: string): string | null => {
    const t = texById.get(id);
    if (!t) return null;
    if (!texIndex.has(id)) { texIndex.set(id, texIndex.size); textures[String(texIndex.get(id))] = opts.texturePath(t); }
    return `#${texIndex.get(id)}`;
  };

  // ---- pass 1: resolve rotations into (box, single rotation) in IR space ----
  interface Resolved { name: string; from: Vec3; to: Vec3; faces: Partial<Record<FaceName, IrFace>>; rot?: { axis: 0 | 1 | 2; angle: number } | { euler: Vec3 }; origin: Vec3 }
  const resolved: Resolved[] = [];
  for (const { c, R, origin } of cubes) {
    const [from, to] = inflatedBox(c);
    if (maxAbsDiff(R, IDENTITY) < 1e-7) { resolved.push({ name: c.name, from, to, faces: c.faces, origin }); continue; }
    if (mode === 'multi_axis') {
      stats.exactRotations++;
      // Vanilla's EulerXYZRotation is rotationZYX(z, y, x) = Rz·Ry·Rx, the same order as Blockbench.
      const e = c.rotation.some((v) => Math.abs(v) > 1e-6) && maxAbsDiff(eulerZYX(c.rotation), R) < 1e-7 ? c.rotation : eulerFromMatrix(R);
      resolved.push({ name: c.name, from, to, faces: c.faces, rot: { euler: e }, origin });
      continue;
    }
    // Compare orientations about the box centre: when a rotation has to be approximated, the box is re-centred
    // on its true rotated position so that only the orientation (not the placement) carries the error.
    const mid: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    const corners: Vec3[] = [];
    for (let i = 0; i < 8; i++) corners.push([(i & 1 ? to[0] : from[0]) - mid[0], (i & 2 ? to[1] : from[1]) - mid[1], (i & 4 ? to[2] : from[2]) - mid[2]]);
    const d = decompose(R, mode, corners);
    let o = origin;
    if (d.error < 1e-6) stats.exactRotations++;
    else {
      stats.approximatedRotations++; stats.maxRotationErrorPx = Math.max(stats.maxRotationErrorPx, d.error);
      const trueMid = add(apply(R, sub(mid, origin)), origin);
      const sh = sub(trueMid, mid);
      for (let i = 0; i < 3; i++) { from[i] += sh[i]; to[i] += sh[i]; }
      o = trueMid;
    }
    // Re-express the box after the cube rotation P about the origin.
    const P = CUBE_ROTATIONS[d.perm];
    const a = add(apply(P, sub(from, o)), o), b = add(apply(P, sub(to, o)), o);
    const nf: Vec3 = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
    const nt: Vec3 = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
    const faces: Partial<Record<FaceName, IrFace>> = {};
    const remap = REMAPS[d.perm];
    for (const f of FACE_NAMES) {
      const face = c.faces[f];
      if (!face) continue;
      const { to: nfName, shift } = remap[f];
      const rot = (((face.rotation ?? 0) / 90 + shift) % 4 + 4) % 4 * 90;
      faces[nfName] = { uv: face.uv, texture: face.texture, ...(rot ? { rotation: rot } : {}) };
    }
    resolved.push({ name: c.name, from: nf, to: nt, faces, rot: Math.abs(d.angle) > 1e-9 ? { axis: d.axis, angle: d.angle } : undefined, origin: o });
  }
  stats.maxRotationErrorPx = round(stats.maxRotationErrorPx, 3);
  if (stats.approximatedRotations) {
    diagnostics.push({ level: 'warning', code: 'java.rotation_approximated', message: `${stats.approximatedRotations} cube rotation(s) cannot be expressed exactly for Minecraft ${opts.mcVersion} (${mode === 'legacy_22_5' ? 'single axis, 22.5° steps' : 'single axis, ±45°'}); nearest allowed rotation used, worst error ${stats.maxRotationErrorPx} px` });
    diagnostics.push({ level: 'info', code: 'java.version_hint', message: mode === 'legacy_22_5' ? 'Target 1.21.6+ for free single-axis angles or 1.21.11+ for exact multi-axis rotations' : 'Target 1.21.11+ for exact multi-axis rotations' });
  }

  // ---- pass 2: fit into the element bounds (-16..32) ----
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const e of resolved) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], e.from[i]); max[i] = Math.max(max[i], e.to[i]); }
  if (!resolved.length) {
    diagnostics.push({ level: 'error', code: 'java.empty', message: 'No cubes to export for this attachment' });
    for (let i = 0; i < 3; i++) { min[i] = 0; max[i] = 0; }
  }
  const centre: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const extent = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 1e-3);
  const pxPerUnit = HEAD_PX_PER_UNIT;
  // Natural size (display scale 1) when it fits; otherwise shrink the elements and scale the display up.
  let k = Math.min(1 / pxPerUnit, 47.99 / extent);
  const userScale = anchor.scale || 1;
  const MIN_K = userScale / (pxPerUnit * 4);
  if (k < MIN_K) {
    diagnostics.push({ level: 'warning', code: 'java.too_large', message: `The model spans ${round(extent, 1)} px; Java display scale is capped at 4, so it renders smaller than the source` });
  }
  const map = (p: Vec3): Vec3 => [8 + k * (p[0] - centre[0]), 8 + k * (p[1] - centre[1]), 8 + k * (p[2] - centre[2])];

  const elements: JavaElement[] = [];
  let outOfBounds = 0;
  for (const e of resolved) {
    const faces: JavaElement['faces'] = {};
    for (const f of FACE_NAMES) {
      const face = e.faces[f];
      if (!face) continue;
      const key = texKey(face.texture);
      const t = texById.get(face.texture);
      if (!key || !t) { stats.droppedFaces++; continue; }
      const su = 16 / t.frameWidth, sv = 16 / t.frameHeight;
      // Some persona sources author UVs slightly outside the frame (negative u); Bedrock clamps such
      // samples to the texture edge, so the Java face does the same instead of shipping invalid UVs.
      const clamp = (n: number) => Math.min(16, Math.max(0, n));
      faces[f] = { uv: [r4(clamp(face.uv[0] * su)), r4(clamp(face.uv[1] * sv)), r4(clamp(face.uv[2] * su)), r4(clamp(face.uv[3] * sv))], texture: key, ...(face.rotation ? { rotation: face.rotation } : {}) };
    }
    if (!Object.keys(faces).length) continue;
    const from = v4(map(e.from)), to = v4(map(e.to));
    if ([...from, ...to].some((v) => v < -16 || v > 32)) outOfBounds++;
    const el: JavaElement = { name: e.name, from, to, faces };
    if (e.rot) {
      const origin = v4(map(e.origin));
      if ('euler' in e.rot) el.rotation = { x: r4(e.rot.euler[0]), y: r4(e.rot.euler[1]), z: r4(e.rot.euler[2]), origin };
      else el.rotation = { angle: r4(e.rot.angle), axis: AXIS_NAME[e.rot.axis], origin };
    }
    elements.push(el);
  }
  stats.elements = elements.length;
  if (outOfBounds) diagnostics.push({ level: 'error', code: 'java.out_of_bounds', message: `${outOfBounds} element(s) fall outside the -16..32 model bounds` });
  if (stats.droppedFaces) diagnostics.push({ level: 'warning', code: 'texture.missing', message: `${stats.droppedFaces} face(s) reference a texture that is not in the package and were dropped` });

  // ---- display transforms ----
  const display: Record<string, DisplayTransform> = {};
  const unitExtent = extent * k;
  const gui = round(Math.min(4, 11.8 / unitExtent), 3);
  if (anchor.kind !== 'display') {
    const pivot = opts.pivot ?? [0, PLAYER_NECK_Y, 0];
    const Ru = eulerZYX(anchor.rotation);
    // Where the model centre must land (px): user transform applied about the pivot, then the offset.
    const target = add(add(apply(Ru, mulS(sub(centre, pivot), userScale)), pivot), anchor.offset);
    const centreY = anchor.neckY + 4;
    let translation = mulS(sub(target, [0, centreY, 0]), 1 / pxPerUnit);
    const clamped = translation.map((v) => Math.max(-80, Math.min(80, v))) as Vec3;
    if (!same(clamped, translation)) {
      diagnostics.push({ level: 'warning', code: 'java.translation_clamped', message: `The display translation ${v4(translation).join(', ')} exceeds Minecraft's ±80 limit and was clamped; the piece will sit closer to the anchor than in the source` });
      translation = clamped;
    }
    const s = Math.min(4, userScale / (pxPerUnit * k));
    const head: DisplayTransform = { translation: v4(translation), scale: [round(s, 4), round(s, 4), round(s, 4)] };
    if (maxAbsDiff(Ru, IDENTITY) > 1e-7) {
      head.rotation = v4(toDisplayRotation(Ru));
      diagnostics.push({ level: 'info', code: 'java.user_rotation', message: 'The manual rotation is applied through the display transform' });
    }
    // key order: rotation, translation, scale
    display.head = head.rotation ? { rotation: head.rotation, translation: head.translation, scale: head.scale } : head;
  }
  display.gui = { rotation: [25, 200, 0], translation: [0, 0, 0], scale: [gui, gui, gui] };
  display.fixed = { rotation: [0, 180, 0], translation: [0, 0, 0], scale: [gui, gui, gui] };
  const ground = round(gui / 2, 3), hand = round(Math.min(4, 7.4 / unitExtent), 3);
  display.ground = { translation: [0, 0, 0], scale: [ground, ground, ground] };
  display.thirdperson_righthand = { rotation: [0, 180, 0], translation: [0, 0, 0], scale: [hand, hand, hand] };
  display.thirdperson_lefthand = { rotation: [0, 180, 0], translation: [0, 0, 0], scale: [hand, hand, hand] };
  display.firstperson_righthand = { rotation: [0, 200, 0], translation: [0, 0, 0], scale: [hand, hand, hand] };
  display.firstperson_lefthand = { rotation: [0, 200, 0], translation: [0, 0, 0], scale: [hand, hand, hand] };

  const first = opts.textures.find((t) => texIndex.has(t.id)) ?? opts.textures.find((t) => t.id === model.textureId);
  const firstKey = [...texIndex.entries()].sort((a, b) => a[1] - b[1])[0];
  if (firstKey) textures.particle = textures[String(firstKey[1])];
  return {
    model: {
      credit: 'Converted by Persona Studio from a Minecraft Bedrock persona piece',
      texture_size: [first?.frameWidth ?? model.textureWidth, first?.frameHeight ?? model.textureHeight],
      textures, elements, display,
    },
    stats, diagnostics, centre, unitsPerPx: k,
  };
}

function eulerFromMatrix(m: Mat3): Vec3 {
  const D = 180 / Math.PI;
  const sy = -m[6];
  if (Math.abs(sy) < 0.9999999) return [Math.atan2(m[7], m[8]) * D, Math.asin(sy) * D, Math.atan2(m[3], m[0]) * D];
  return [0, sy > 0 ? 90 : -90, Math.atan2(-m[1], m[4]) * D];
}

/** Matrix of a Java element rotation as the client applies it. */
export function elementRotationMatrix(r: NonNullable<JavaElement['rotation']>): Mat3 {
  if ('axis' in r) return rotAxis(AXIS_NAME.indexOf(r.axis) as 0 | 1 | 2, r.angle);
  return eulerZYX([r.x, r.y, r.z]);
}

/** Deepest / nearest model-space z over every element corner, rotations applied. */
export function zExtent(m: JavaModel): { deep: number; near: number } {
  let deep = -Infinity, near = Infinity;
  for (const e of m.elements) {
    const [x0, y0, z0] = e.from, [x1, y1, z1] = e.to;
    let corners: Vec3[] = [[x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0], [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]];
    const r = e.rotation;
    if (r) {
      const R = elementRotationMatrix(r);
      const o = r.origin;
      corners = corners.map((c) => { const t = apply(R, sub(c, o)); return [o[0] + t[0], o[1] + t[1], o[2] + t[2]]; });
    }
    for (const c of corners) { deep = Math.max(deep, c[2]); near = Math.min(near, c[2]); }
  }
  if (!Number.isFinite(deep)) return { deep: 8, near: 8 };
  return { deep, near };
}

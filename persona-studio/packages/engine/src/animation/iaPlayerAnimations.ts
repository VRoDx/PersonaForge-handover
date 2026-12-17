/**
 * ItemsAdder 4.0.18 `.player_animations` writer.
 *
 * Re-implements what the "ItemsAdder Entity Model" Blockbench plugin
 * (github.com/ItemsAdder/itemsadder-entity, v1.3.5) bakes, so the file can be
 * generated without Blockbench. Sources are given per convention below; all of
 * them were validated numerically against the real built-in
 * `internal/player/player.player_animations` (16 animations, see test + report).
 */

export type Vec3 = [number, number, number];

/** Local animated transform of one rig bone at one time, in Blockbench 5.x keyframe convention: rotation = Euler degrees, position = px offset, scale = factors. */
export interface IaLocalPose {
  rotation: Vec3;
  position: Vec3;
  scale: Vec3;
}

export interface IaEmoteInput {
  name: string;
  length: number;
  loop: boolean;
  /** Local pose of a rig bone at time t (seconds); missing bones = identity. */
  sample: (bone: string, t: number) => IaLocalPose | undefined;
  /** Plugin `animType` ("idle" | "walk" | "other"); default "other". */
  animType?: string;
  /** Emitted as the string "true" (as in the shipped file); omitted when falsy. */
  canPlayerMove?: boolean;
  /** Optional loop markers (seconds) → loopStartTime / loopEndTime. */
  loopStartTime?: number;
  loopEndTime?: number;
}

/**
 * Built-in player skeleton, Blockbench px (src/assets/player_emote_examples.json outliner).
 * `sus_6` exists in the project but is never exported (internalPlayer.ts, jar bones list).
 */
export const IA_PLAYER_RIG: ReadonlyArray<{ name: string; parent?: string; pivot: Vec3; boneType: string }> = [
  { name: 'main', pivot: [0, 0, 0], boneType: '' },
  { name: 'pbody_2', parent: 'main', pivot: [0, 12, 0], boneType: '' },
  { name: 'phead_0', parent: 'pbody_2', pivot: [0, 24, 0], boneType: 'head' },
  { name: 'hat_slot', parent: 'phead_0', pivot: [1, 13, -0.3], boneType: 'hatPivot' },
  { name: 'parm_left_3', parent: 'pbody_2', pivot: [-5.15, 22, 0], boneType: '' },
  { name: 'left_arm_slot', parent: 'parm_left_3', pivot: [-5.15, 12, 0], boneType: 'leftHandPivot' },
  { name: 'parm_right_4', parent: 'pbody_2', pivot: [5.25, 22, 0], boneType: '' },
  { name: 'right_arm_slot', parent: 'parm_right_4', pivot: [5.75, 12, 0], boneType: 'rightHandPivot' },
  { name: 'pleg_left_1', parent: 'main', pivot: [-1.8, 12, 0], boneType: '' },
  { name: 'pleg_right_5', parent: 'main', pivot: [1.9, 12, 0], boneType: '' },
];

// constants/compat.ts
const MODEL_UNIT = 16; // MINECRAFT_MODEL_UNIT
const POS_ROUNDING = 100000; // ANIMATION_POSITION_ROUNDING (animationRenderer.getPositions)
const EXPORT_ROUNDING = 10000; // EXPORT_TRANSFORM_ROUNDING (animationFileBuilder)
const SCALE_ROUNDING = 1000; // util/misc.roundScale
const HEAD_Y_OFFSET = -1.913; // PLAYER_EMOTE_HEAD_Y_OFFSET, added to every exported pos.y (bones and frames)
const INTERNAL_PIVOT_OFFSET: Vec3 = [-1, 10, 0.5]; // INTERNAL_PLAYER_PIVOT_OFFSET, hat/hand slots only
const STEP = 0.05; // sample step of animationRenderer.renderAnimation (20 fps)
const DEFAULT_SCALE_KEY = '1-1-1';

/** Bones written to the file, in the order of the shipped `bones` array (Group.all order). */
const BONE_ORDER = [
  'hat_slot', 'left_arm_slot', 'right_arm_slot', 'phead_0', 'parm_left_3',
  'pbody_2', 'pleg_left_1', 'pleg_right_5', 'parm_right_4',
];
/** Per-animation `bones` object order in the shipped file (alphabetical). */
const ANIM_BONE_ORDER = [...BONE_ORDER].sort();
const MAX_HEAD_ROT: Record<string, { x: number; y: number }> = { phead_0: { x: 40, y: 75 } };
const SLOT_TYPES = new Set(['hatPivot', 'leftHandPivot', 'rightHandPivot']);

const roundToN = (v: number, n: number): number => Math.round(v * n) / n + 0; // + 0 turns -0 into 0
const rig = new Map(IA_PLAYER_RIG.map((b) => [b.name, b]));

// ---- minimal affine math (row-major 3x3 + translation) --------------------

interface Xf { m: number[]; t: Vec3 }
const mul3 = (a: number[], b: number[]): number[] => {
  const o = new Array<number>(9).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    o[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!;
  }
  return o;
};
const apply = (m: number[], v: Vec3): Vec3 => [
  m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
  m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
  m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
];
const rx = (a: number): number[] => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
const ry = (a: number): number[] => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const rz = (a: number): number[] => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

/**
 * Blockbench group mesh transform (THREE.Object3D, rotation order 'ZYX').
 * Blockbench 5.x keyframe k → mesh: rotation = (kx, -ky, -kz), position += (-px, py, pz), scale *= s.
 * (modelFormat.js `migrateLegacyAnimationRotations`: project format 0.0 → 1.0 negates stored
 * rotation x and z; the 0.0/Blockbench-4 mesh rotation was (-x, -y, z), hence the above.)
 */
function localXf(bone: string, pose: IaLocalPose | undefined): Xf {
  const def = rig.get(bone)!;
  const parent = def.parent ? rig.get(def.parent)!.pivot : ([0, 0, 0] as Vec3);
  const p = pose ?? { rotation: [0, 0, 0] as Vec3, position: [0, 0, 0] as Vec3, scale: [1, 1, 1] as Vec3 };
  const t: Vec3 = [
    def.pivot[0] - parent[0] - p.position[0],
    def.pivot[1] - parent[1] + p.position[1],
    def.pivot[2] - parent[2] + p.position[2],
  ];
  // animationRenderer.getPositions: slot offset is added to mesh.position (parent frame) before the world lookup
  if (SLOT_TYPES.has(def.boneType)) for (let i = 0; i < 3; i++) t[i]! += INTERNAL_PIVOT_OFFSET[i]!;
  const r = mul3(rz(rad(-p.rotation[2])), mul3(ry(rad(-p.rotation[1])), rx(rad(p.rotation[0]))));
  const m = mul3(r, [p.scale[0], 0, 0, 0, p.scale[1], 0, 0, 0, p.scale[2]]);
  return { m, t };
}

function worldXf(bone: string, t: number, e: IaEmoteInput, cache: Map<string, Xf>): Xf {
  const hit = cache.get(bone);
  if (hit) return hit;
  const local = localXf(bone, e.sample(bone, t));
  const parent = rig.get(bone)!.parent;
  let out = local;
  if (parent) {
    const pw = worldXf(parent, t, e, cache);
    const o = apply(pw.m, local.t);
    out = { m: mul3(pw.m, local.m), t: [pw.t[0] + o[0], pw.t[1] + o[1], pw.t[2] + o[2]] };
  }
  cache.set(bone, out);
  return out;
}

interface BoneFrame { pos: Vec3; rot: Vec3; scale: Vec3 }

/** animationRenderer.getData: world pos (px/16, rounded 1e5), world Euler ZYX, world scale; sign flips pos (-x,y,-z), rot (-x,-y,z). */
function bakeBone(x: Xf): BoneFrame {
  const sx = Math.hypot(x.m[0]!, x.m[3]!, x.m[6]!);
  const sy = Math.hypot(x.m[1]!, x.m[4]!, x.m[7]!);
  const sz = Math.hypot(x.m[2]!, x.m[5]!, x.m[8]!);
  const m = [x.m[0]! / sx, x.m[1]! / sy, x.m[2]! / sz, x.m[3]! / sx, x.m[4]! / sy, x.m[5]! / sz, x.m[6]! / sx, x.m[7]! / sy, x.m[8]! / sz];
  // THREE.Euler.setFromRotationMatrix, order 'ZYX'
  const m31 = m[6]!;
  const ey = Math.asin(-Math.max(-1, Math.min(1, m31)));
  let ex: number, ez: number;
  if (Math.abs(m31) < 0.9999999) { ex = Math.atan2(m[7]!, m[8]!); ez = Math.atan2(m[3]!, m[0]!); }
  else { ex = 0; ez = Math.atan2(-m[1]!, m[4]!); }
  const w = (v: number): number => roundToN(v / MODEL_UNIT, POS_ROUNDING);
  return { pos: [-w(x.t[0]), w(x.t[1]), -w(x.t[2])], rot: [-deg(ex), -deg(ey), deg(ez)], scale: [sx, sy, sz] };
}

/** Static pose used for `bones[]` (staticAnimation frame 0, animationFileBuilder.generateBoneData). */
function restBone(name: string): Record<string, unknown> {
  const def = rig.get(name)!;
  const cache = new Map<string, Xf>();
  const none = { sample: () => undefined } as unknown as IaEmoteInput;
  const f = bakeBone(worldXf(name, 0, none, cache));
  const parents: string[] = [];
  // Shipped file: slot bones have parents [] even though they hang under head/arms.
  if (!SLOT_TYPES.has(def.boneType)) {
    for (let p = def.parent; p; p = rig.get(p)!.parent) parents.push(p);
  }
  const mh = MAX_HEAD_ROT[name];
  return {
    name,
    boneType: def.boneType,
    ...(mh ? { maxHeadRotX: mh.x, maxHeadRotY: mh.y } : {}),
    parents,
    pos: [roundToN(f.pos[0], EXPORT_ROUNDING), roundToN(f.pos[1] + HEAD_Y_OFFSET, EXPORT_ROUNDING), roundToN(f.pos[2], EXPORT_ROUNDING)],
    rot: f.rot.map((v) => roundToN(v, EXPORT_ROUNDING)),
    scales: [DEFAULT_SCALE_KEY],
  };
}

/** Frame times exactly as animationRenderer.renderAnimation: accumulate 0.05 in floating point; non-loop adds one extra step. */
function frameTimes(length: number, loop: boolean): number[] {
  const end = loop ? length : length + STEP;
  const out: number[] = [];
  for (let i = 0; i <= end; i += STEP) out.push(i);
  return out;
}

function bakeAnimation(e: IaEmoteInput): { anim: Record<string, unknown>; frames: number } {
  const times = frameTimes(e.length, e.loop);
  const perBone: Record<string, unknown[]> = Object.fromEntries(ANIM_BONE_ORDER.map((b) => [b, [] as unknown[]]));
  const sounds: unknown[][] = [];
  const particles: unknown[][] = [];
  let maxDistance = -Infinity;
  for (const raw of times) {
    const t = Math.round(raw * 20) / 20; // BB timeline snapping 20
    const cache = new Map<string, Xf>();
    for (const b of ANIM_BONE_ORDER) {
      const f = bakeBone(worldXf(b, t, e, cache));
      maxDistance = Math.max(maxDistance, Math.sqrt(f.pos[0] ** 2 + f.pos[1] ** 2 + f.pos[2] ** 2)); // before head offset
      const s = f.scale.map((v) => roundToN(v, SCALE_ROUNDING));
      perBone[b]!.push({
        pos: [roundToN(f.pos[0], EXPORT_ROUNDING), roundToN(f.pos[1] + HEAD_Y_OFFSET, EXPORT_ROUNDING), roundToN(f.pos[2], EXPORT_ROUNDING)],
        rot: f.rot.map((v) => roundToN(v, EXPORT_ROUNDING)),
        scale_str: `${s[0]}-${s[1]}-${s[2]}`,
        scale: s,
      });
    }
    sounds.push([]);
    particles.push([]);
  }
  const bones = Object.fromEntries(ANIM_BONE_ORDER.map((b) => [b, { keyframes: perBone[b] }]));
  const anim: Record<string, unknown> = {
    name: e.name,
    animType: e.animType ?? 'other',
    ...(e.canPlayerMove ? { canPlayerMove: 'true' } : {}),
    maxDistance,
    loopMode: e.loop ? 'loop' : 'once',
    length: e.length,
    bones,
    effects: { sounds: { keyframes: sounds }, particles: { keyframes: particles } },
    ...(e.loopStartTime !== undefined ? { loopStartTime: e.loopStartTime } : {}),
    ...(e.loopEndTime !== undefined ? { loopEndTime: e.loopEndTime } : {}),
  };
  return { anim, frames: times.length };
}

export function buildPlayerAnimations(emotes: IaEmoteInput[]): { json: unknown; frameCounts: Record<string, number>; warnings: string[] } {
  const warnings: string[] = [];
  const frameCounts: Record<string, number> = {};
  const animations: unknown[] = [];
  const seen = new Set<string>();
  for (const e of emotes) {
    if (!/^[a-z0-9_]+$/.test(e.name)) warnings.push(`emote id "${e.name}" should match [a-z0-9_]`);
    if (seen.has(e.name)) { warnings.push(`duplicate emote "${e.name}" skipped`); continue; }
    if (!(e.length > 0)) { warnings.push(`emote "${e.name}" has no length; skipped (plugin rejects <=1 frame)`); continue; }
    seen.add(e.name);
    const { anim, frames } = bakeAnimation(e);
    frameCounts[e.name] = frames;
    animations.push(anim);
  }
  // animationFileBuilder.createAnimationFile: bones, animations, rotationMode ("precise" from project settings)
  const json = { bones: BONE_ORDER.map(restBone), animations, rotationMode: 'precise' };
  return { json, frameCounts, warnings };
}

/** Compares the generated `bones[]` with a template file's (name/boneType/parents exact, pos/rot numeric). */
export function restPoseMatchesTemplate(json: unknown, template: unknown): { ok: boolean; maxPosError: number; maxRotError: number } {
  type B = { name: string; boneType?: string; parents?: string[]; pos: number[]; rot: number[] };
  const a = ((json as { bones?: B[] })?.bones ?? []) as B[];
  const b = ((template as { bones?: B[] } | B[])) as { bones?: B[] } | B[];
  const tb = (Array.isArray(b) ? b : b?.bones ?? []) as B[];
  let maxPosError = 0;
  let maxRotError = 0;
  let ok = true;
  for (const ref of tb) {
    const got = a.find((x) => x.name === ref.name);
    if (!got) { ok = false; continue; }
    if ((got.boneType ?? '') !== (ref.boneType ?? '') || (got.parents ?? []).join() !== (ref.parents ?? []).join()) ok = false;
    for (let i = 0; i < 3; i++) {
      maxPosError = Math.max(maxPosError, Math.abs(got.pos[i]! - ref.pos[i]!));
      maxRotError = Math.max(maxRotError, Math.abs(got.rot[i]! - ref.rot[i]!));
    }
  }
  return { ok: ok && maxPosError < 1e-6 && maxRotError < 1e-6, maxPosError, maxRotError };
}

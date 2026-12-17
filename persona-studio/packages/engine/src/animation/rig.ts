import type { IrAnimation, IrKeyframe, Vec3 } from '../ir/types.js';
import { IDENTITY, add, apply, eulerZYX, mul, mulV, sub, type Mat3 } from '../math/mat.js';
import { evalMolang } from './molang.js';

export interface RigBone { name: string; parent?: string; pivot: Vec3; aliases?: string[] }

/** Persona emote rig in IR space. Order is parent-first. */
export const PERSONA_RIG: RigBone[] = [
  { name: 'root', pivot: [0, 0, 0] },
  { name: 'hip', parent: 'root', pivot: [0, 12, 0], aliases: ['waist'] },
  { name: 'body', parent: 'hip', pivot: [0, 24, 0] },
  { name: 'head', parent: 'body', pivot: [0, 24, 0] },
  { name: 'rightArm', parent: 'body', pivot: [5, 22, 0] },
  { name: 'leftArm', parent: 'body', pivot: [-5, 22, 0] },
  { name: 'rightLeg', parent: 'root', pivot: [1.9, 12, 0] },
  { name: 'leftLeg', parent: 'root', pivot: [-1.9, 12, 0] },
];

export interface LocalPose { rotation: Vec3; position: Vec3; scale: Vec3 }
export interface WorldPose { r: Mat3; t: Vec3; s: Vec3 }

function evalSide(k: IrKeyframe, side: 'pre' | 'post', t: number): Vec3 {
  const v = k[side];
  if (!k.molang) return v;
  const src = k.molang[side];
  const out: Vec3 = [v[0], v[1], v[2]];
  for (let i = 0; i < 3; i++) {
    const s = src[i];
    if (s) { try { out[i] = evalMolang(s, { animTime: t }) * k.molang.sign[i]; } catch { /* keep the value sampled at the keyframe */ } }
  }
  return out;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Samples one channel at time t. Molang keyframes are evaluated at t, like Bedrock does, then interpolated. */
export function sampleChannel(keys: IrKeyframe[], t: number, fallback: Vec3): Vec3 {
  if (!keys.length) return fallback;
  if (t <= keys[0].time) return evalSide(keys[0], keys.length === 1 ? 'post' : 'pre', t);
  const last = keys[keys.length - 1];
  if (t >= last.time) return evalSide(last, 'post', t);
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].time <= t) i++;
  const k0 = keys[i], k1 = keys[i + 1];
  const a = evalSide(k0, 'post', t), b = evalSide(k1, 'pre', t);
  if (k0.interpolation === 'step') return a;
  const f = (t - k0.time) / (k1.time - k0.time || 1);
  if (k0.interpolation === 'catmullrom' || k1.interpolation === 'catmullrom') {
    const p = i > 0 ? evalSide(keys[i - 1], 'post', t) : a;
    const n = i + 2 < keys.length ? evalSide(keys[i + 2], 'pre', t) : b;
    return [catmull(p[0], a[0], b[0], n[0], f), catmull(p[1], a[1], b[1], n[1], f), catmull(p[2], a[2], b[2], n[2], f)];
  }
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

const trackFor = (anim: IrAnimation, bone: RigBone) => anim.tracks.find((t) => t.bone === bone.name || bone.aliases?.includes(t.bone));

/** Local (parent-relative) animated transform of one rig bone, Blockbench convention. */
export function localPoseAt(anim: IrAnimation, bone: RigBone, t: number): LocalPose {
  const tr = trackFor(anim, bone);
  if (!tr) return { rotation: [0, 0, 0], position: [0, 0, 0], scale: [1, 1, 1] };
  return {
    rotation: sampleChannel(tr.rotation, t, [0, 0, 0]),
    position: sampleChannel(tr.position, t, [0, 0, 0]),
    scale: sampleChannel(tr.scale, t, [1, 1, 1]),
  };
}

/**
 * World transforms of the persona rig at time t. A rest-space point p of bone B is posed as
 * r * (s ∘ (p - B.pivot)) + t.
 */
export function poseAt(anim: IrAnimation, time: number, rig: RigBone[] = PERSONA_RIG): Map<string, WorldPose> {
  const out = new Map<string, WorldPose>();
  for (const b of rig) {
    const l = localPoseAt(anim, b, time);
    const lr = eulerZYX(l.rotation);
    const parent = b.parent ? out.get(b.parent) : undefined;
    if (!parent) {
      out.set(b.name, { r: lr, t: add(b.pivot, l.position), s: l.scale });
      continue;
    }
    const pp = rig.find((x) => x.name === b.parent)!.pivot;
    const d = add(sub(b.pivot, pp), l.position);
    out.set(b.name, { r: mul(parent.r, lr), t: add(parent.t, apply(parent.r, mulV(parent.s, d))), s: mulV(parent.s, l.scale) });
  }
  return out;
}

export const REST_POSE: Map<string, WorldPose> = new Map(PERSONA_RIG.map((b) => [b.name, { r: IDENTITY, t: b.pivot, s: [1, 1, 1] as Vec3 }]));

/** Bones animated by the animation that the rig does not know (e.g. leftItem), for diagnostics. */
export function unmappedBones(anim: IrAnimation, rig: RigBone[] = PERSONA_RIG): string[] {
  return anim.tracks.map((t) => t.bone).filter((n) => !rig.some((b) => b.name === n || b.aliases?.includes(n)));
}

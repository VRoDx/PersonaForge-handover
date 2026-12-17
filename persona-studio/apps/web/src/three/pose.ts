import * as THREE from 'three';
import type { PoseData, PoseFrame } from '../api/types';
import { RIG_PIVOTS } from './mannequin';

const cache = new WeakMap<PoseData, Map<string, THREE.Quaternion[]>>();

function quatsFor(pose: PoseData, bone: string): THREE.Quaternion[] {
  let m = cache.get(pose);
  if (!m) { m = new Map(); cache.set(pose, m); }
  let q = m.get(bone);
  if (!q) {
    q = pose.frames.map((f) => {
      const r = f[bone]?.r ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const mat = new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
      return new THREE.Quaternion().setFromRotationMatrix(mat);
    });
    m.set(bone, q);
  }
  return q;
}

/**
 * Posed matrix per rig bone at `time` seconds. Maps a rest-space point p of bone B to
 * r*(s*(p - pivot)) + t, interpolating between the sampled frames.
 */
export function samplePose(pose: PoseData, time: number): Map<string, THREE.Matrix4> {
  const out = new Map<string, THREE.Matrix4>();
  const n = pose.frames.length;
  if (!n) return out;
  const x = Math.min(Math.max(time * pose.fps, 0), n - 1);
  const i0 = Math.floor(x);
  const i1 = Math.min(i0 + 1, n - 1);
  const a = x - i0;
  const f0: PoseFrame = pose.frames[i0];
  const f1: PoseFrame = pose.frames[i1];
  for (const rig of pose.rig) {
    const b = rig.name;
    const t0 = f0[b];
    const t1 = f1[b];
    if (!t0 || !t1) continue;
    const qs = quatsFor(pose, b);
    const q = qs[i0].clone().slerp(qs[i1], a);
    const t = new THREE.Vector3(...t0.t).lerp(new THREE.Vector3(...t1.t), a);
    const s = new THREE.Vector3(...t0.s).lerp(new THREE.Vector3(...t1.s), a);
    const pv = rig.pivot ?? RIG_PIVOTS[b] ?? [0, 0, 0];
    const m = new THREE.Matrix4().compose(t, q, s).multiply(new THREE.Matrix4().makeTranslation(-pv[0], -pv[1], -pv[2]));
    out.set(b, m);
  }
  return out;
}

import type { IrAnimation, IrModel, PersonaCosmetic, Vec3 } from '../ir/types.js';
import { PERSONA_RIG, REST_POSE, poseAt, type WorldPose } from '../animation/rig.js';
import { animatesModelBones, poseModel } from '../animation/synth.js';
import type { AttachmentOverride } from '../convert/pipeline.js';
import { add, apply, eulerZYX, mulS, sub, type Mat3 } from '../math/mat.js';
import { encodePng } from '../source/png.js';
import { bestFrame, boxQuads, collectQuads, renderQuads, type IconOptions, type PointTransform, type Quad } from './rasterizer.js';

export interface MannequinBox { bone: string; from: Vec3; to: Vec3; color: [number, number, number, number] }

/** Neutral flat-shaded player (no Mojang textures). Steve arms are 4 px wide, Alex arms 3 px. */
export function mannequinBoxes(slim = false): MannequinBox[] {
  const skin: [number, number, number, number] = [196, 170, 150, 255];
  const shirt: [number, number, number, number] = [110, 124, 148, 255];
  const legs: [number, number, number, number] = [74, 80, 104, 255];
  const arm = slim ? 3 : 4;
  return [
    { bone: 'head', from: [-4, 24, -4], to: [4, 32, 4], color: skin },
    { bone: 'body', from: [-4, 12, -2], to: [4, 24, 2], color: shirt },
    { bone: 'rightArm', from: [4, 12, -2], to: [4 + arm, 24, 2], color: skin },
    { bone: 'leftArm', from: [-4 - arm, 12, -2], to: [-4, 24, 2], color: skin },
    { bone: 'rightLeg', from: [-0.1, 0, -2], to: [3.9, 12, 2], color: legs },
    { bone: 'leftLeg', from: [-3.9, 0, -2], to: [0.1, 12, 2], color: legs },
  ];
}

const pivotOf = new Map(PERSONA_RIG.map((b) => [b.name, b.pivot]));

function poseTransform(bone: string, pose: Map<string, WorldPose>): PointTransform {
  const w = pose.get(bone) ?? REST_POSE.get(bone)!;
  const pivot = pivotOf.get(bone)!;
  const m: Mat3 = [w.r[0] * w.s[0], w.r[1] * w.s[1], w.r[2] * w.s[2], w.r[3] * w.s[0], w.r[4] * w.s[1], w.r[5] * w.s[2], w.r[6] * w.s[0], w.r[7] * w.s[1], w.r[8] * w.s[2]];
  return { m: w.r, apply: (p) => add(apply(m, sub(p, pivot)), w.t) };
}

export function mannequinQuads(pose: Map<string, WorldPose> = REST_POSE, slim = false): Quad[] {
  return mannequinBoxes(slim).flatMap((b) => boxQuads(b.from, b.to, b.color, poseTransform(b.bone, pose)));
}

/** The moment of an emote that differs most from the rest pose: a recognisable still for icons. */
export function keyPoseTime(anim: IrAnimation): number {
  let best = 0, bestScore = -1;
  const steps = Math.max(2, Math.min(200, Math.round(anim.length * 10)));
  for (let i = 0; i <= steps; i++) {
    const t = (anim.length * i) / steps;
    const pose = poseAt(anim, t);
    let score = 0;
    for (const b of PERSONA_RIG) {
      const w = pose.get(b.name)!;
      score += Math.abs(w.r[0] - 1) + Math.abs(w.r[4] - 1) + Math.abs(w.r[8] - 1) + (Math.abs(w.t[0] - b.pivot[0]) + Math.abs(w.t[1] - b.pivot[1]) + Math.abs(w.t[2] - b.pivot[2])) / 16;
    }
    if (score > bestScore + 1e-9) { best = t; bestScore = score; }
  }
  return best;
}

const PLAYER_BOUNDS: [Vec3, Vec3] = [[-9, 0, -9], [9, 33, 9]];

/** Renders the posed mannequin for an emote at `time` (default: its key pose). */
export function renderEmoteIcon(cos: PersonaCosmetic, opts: IconOptions = {}, time?: number, slim = false): Uint8Array {
  const anim = cos.animations[0];
  const pose = anim ? poseAt(anim, Math.min(Math.max(time ?? keyPoseTime(anim), 0), anim.length)) : REST_POSE;
  const quads = mannequinQuads(pose, slim);
  return encodePng(renderQuads(quads, { yaw: 25, pitch: 15, ...opts, bounds: [[-14, -2, -14], [14, 36, 14]] }));
}

/** Same transform the Java converter applies for a manual attachment: rotate/scale about the pivot, then offset. */
export function overrideTransform(ov: AttachmentOverride | undefined, pivot: Vec3): PointTransform | undefined {
  if (!ov || (!ov.offset && !ov.rotation && ov.scale === undefined)) return undefined;
  const R = eulerZYX(ov.rotation ?? [0, 0, 0]);
  const s = ov.scale ?? 1;
  const off = ov.offset ?? [0, 0, 0];
  return { m: R, apply: (p) => add(add(apply(R, mulS(sub(p, pivot), s)), pivot), off) };
}

/** Renders the cosmetic on the mannequin (the IR geometry is already in player space). */
export function renderOnPlayer(cos: PersonaCosmetic, opts: IconOptions = {}, extra: { slim?: boolean; override?: AttachmentOverride; time?: number } = {}): Uint8Array {
  if (cos.classification.category === 'emote') return renderEmoteIcon(cos, opts, extra.time, extra.slim);
  const id = extra.slim && cos.slimModelId ? cos.slimModelId : cos.primaryModelId;
  let model = cos.models.find((m) => m.identifier === id);
  if (model && extra.time !== undefined) {
    // Synthesised/source animations on the cosmetic's own bones: pose the model at `time`.
    const anim = cos.animations.find((a) => animatesModelBones(a, model!));
    if (anim) model = poseModel(model, anim, extra.time);
  }
  const quads = mannequinQuads(REST_POSE, extra.slim);
  const bounds: [Vec3, Vec3] = [[...PLAYER_BOUNDS[0]], [...PLAYER_BOUNDS[1]]];
  if (model) {
    const pivot: Vec3 = cos.classification.category === 'head' || cos.classification.category === 'face' ? [0, 24, 0] : cos.attachment.pivot;
    const frame = opts.frame ?? Math.max(0, ...cos.textures.filter((t) => t.id === model.textureId).map(bestFrame));
    // The auto attachment offset (e.g. the default upper-back lift for back pieces) is the base; a manual
    // override replaces each component of it, matching how convertCosmetic merges them.
    const ov = extra.override;
    const merged = {
      offset: ov?.offset ?? cos.attachment.offset,
      rotation: ov?.rotation ?? cos.attachment.rotation,
      scale: ov?.scale ?? cos.attachment.scale,
    };
    const cq = collectQuads(model, cos.textures, { ...opts, frame }, overrideTransform(merged, pivot));
    for (const q of cq) for (const p of q.p) for (let i = 0; i < 3; i++) { bounds[0][i] = Math.min(bounds[0][i], p[i]); bounds[1][i] = Math.max(bounds[1][i], p[i]); }
    quads.push(...cq);
  }
  return encodePng(renderQuads(quads, { yaw: 25, pitch: 15, ...opts, bounds }));
}

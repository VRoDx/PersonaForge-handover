import type { IrAnimation, Vec3 } from '../ir/types.js';
import { apply, mul, sub, toEulerZYX, transpose, type Mat3 } from '../math/mat.js';
import { IA_PLAYER_RIG, buildPlayerAnimations, type IaEmoteInput, type IaLocalPose } from './iaPlayerAnimations.js';
import { PERSONA_RIG, poseAt, unmappedBones, type WorldPose } from './rig.js';

/** ItemsAdder built-in player bone → persona rig bone that drives it. */
const IA_TO_PERSONA: Record<string, string> = {
  main: 'root', pbody_2: 'body', phead_0: 'head', parm_left_3: 'leftArm', parm_right_4: 'rightArm',
  pleg_left_1: 'leftLeg', pleg_right_5: 'rightLeg',
};

export interface BakedEmote {
  /** Emote id (also the animation name inside the .player_animations file). */
  name: string;
  input: IaEmoteInput;
  frameCount: number;
  length: number;
  loop: boolean;
  warnings: string[];
}

const personaPivot = new Map(PERSONA_RIG.map((b) => [b.name, b.pivot]));
const iaBone = new Map(IA_PLAYER_RIG.map((b) => [b.name, b]));

/**
 * Converts a persona emote into an ItemsAdder emote. The persona rig (root > hip > body > head/arms, root > legs)
 * is posed in world space, then each ItemsAdder bone gets the local transform that reproduces the world pose of
 * the persona bone it stands for; this folds the hip and body bones into ItemsAdder's single pbody_2.
 */
export function bakeIaEmote(anim: IrAnimation, id: string): BakedEmote {
  const warnings: string[] = [];
  const unmapped = unmappedBones(anim);
  if (unmapped.length) warnings.push(`Bones without an ItemsAdder counterpart are ignored: ${unmapped.join(', ')}`);
  for (const w of anim.warnings) warnings.push(w);
  const loop = anim.loop === true;
  if (anim.loop === 'hold_on_last_frame') warnings.push('"hold_on_last_frame" has no ItemsAdder equivalent; the emote plays once');

  let cacheT = NaN;
  let world = new Map<string, { r: Mat3; w: Vec3; s: Vec3 }>();
  const worldAt = (t: number) => {
    if (t === cacheT) return world;
    const pose = poseAt(anim, Math.min(Math.max(t, 0), anim.length));
    world = new Map();
    for (const [ia, pb] of Object.entries(IA_TO_PERSONA)) {
      const p: WorldPose = pose.get(pb)!;
      const q = iaBone.get(ia)!.pivot;
      const rel = sub(q, personaPivot.get(pb)!);
      const o = apply(p.r, [rel[0] * p.s[0], rel[1] * p.s[1], rel[2] * p.s[2]]);
      world.set(ia, { r: p.r, w: [p.t[0] + o[0], p.t[1] + o[1], p.t[2] + o[2]], s: p.s });
    }
    cacheT = t;
    return world;
  };

  const sample = (bone: string, t: number): IaLocalPose | undefined => {
    if (!IA_TO_PERSONA[bone]) return undefined;
    const w = worldAt(t);
    const b = w.get(bone)!;
    const def = iaBone.get(bone)!;
    const parent = def.parent ? w.get(def.parent) : undefined;
    let L: Mat3, d: Vec3, s: Vec3;
    if (parent) {
      const inv = transpose(parent.r);
      L = mul(inv, b.r);
      const rel = apply(inv, sub(b.w, parent.w));
      const rest = sub(def.pivot, iaBone.get(def.parent!)!.pivot);
      d = [rel[0] / (parent.s[0] || 1) - rest[0], rel[1] / (parent.s[1] || 1) - rest[1], rel[2] / (parent.s[2] || 1) - rest[2]];
      s = [b.s[0] / (parent.s[0] || 1), b.s[1] / (parent.s[1] || 1), b.s[2] / (parent.s[2] || 1)];
    } else {
      L = b.r; d = sub(b.w, def.pivot); s = b.s;
    }
    const e = toEulerZYX(L);
    // iaPlayerAnimations expects Blockbench 5.x keyframe values: mesh rotation = (kx, -ky, -kz), position = (-px, py, pz).
    return { rotation: [e[0], -e[1], -e[2]], position: [-d[0], d[1], d[2]], scale: s };
  };

  const input: IaEmoteInput = { name: id, length: Math.max(anim.length, 0.1), loop, sample };
  const probe = buildPlayerAnimations([input]);
  return { name: id, input, frameCount: probe.frameCounts[id] ?? 0, length: input.length, loop, warnings: [...warnings, ...probe.warnings] };
}

/** One `.player_animations` document holding every emote of an export. */
export function buildEmoteFile(emotes: BakedEmote[]): unknown {
  return buildPlayerAnimations(emotes.map((e) => e.input)).json;
}

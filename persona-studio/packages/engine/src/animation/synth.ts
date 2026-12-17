import type { IrAnimation, IrBoneTrack, IrKeyframe, IrModel, PersonaCosmetic, Vec3 } from '../ir/types.js';
import { apply, eulerZYX, sub, add } from '../math/mat.js';

/**
 * Ambient animation synthesis.
 *
 * Bedrock persona pieces are animated by the engine's persona renderer, not by files in the
 * package: `persona_back` pieces visibly flap/sway on the player while nothing in the ZIP moves.
 * Java resource packs cannot animate a worn item model, so the faithful equivalent is to
 * synthesise the ambient motion as a real looping bone animation on the piece's carrier bone.
 * The animation then rides every downstream consumer that understands bones: the editable
 * .bbmodel export (ModelEngine/BetterModel import), the on-player preview and the pose API.
 *
 * The rule is generic — no cosmetic is special-cased:
 *   - back pieces (wings, capes, tails): the carrier bone (the one carrying the geometry,
 *     parented to the body) flaps about X through the piece's attachment pivot.
 *   - amplitude and period derive from the piece's mass and span: small compact pieces sway
 *     gently, large broad wings flap wider and faster.
 */

const kf = (t: number, deg: Vec3, interpolation: IrKeyframe['interpolation'] = 'catmullrom'): IrKeyframe => ({
  time: t, pre: [...deg] as Vec3, post: [...deg] as Vec3, interpolation,
});

/** X-amplitude (deg) and period (s) from the carrier bone's span, measured in IR px. */
export function flapParams(model: IrModel, boneName: string): { amplitude: number; period: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity, cubes = 0;
  for (const b of model.bones) {
    if (b.name !== boneName) continue;
    for (const c of b.cubes) {
      cubes++;
      // Measure the SPAN AFTER the cube's own rotation: persona wing membranes are flat panels
      // folded outward by ±45° Y-rotations, and the unrotated bounds would collapse to a sliver.
      const R = eulerZYX(c.rotation);
      const rotated = Math.abs(c.rotation[1]) > 1e-6 || Math.abs(c.rotation[0]) > 1e-6 || Math.abs(c.rotation[2]) > 1e-6;
      for (let corner = 0; corner < 8; corner++) {
        const p: Vec3 = [
          corner & 1 ? c.to[0] : c.from[0],
          corner & 2 ? c.to[1] : c.from[1],
          corner & 4 ? c.to[2] : c.from[2],
        ];
        const q = rotated ? add(apply(R, sub(p, c.origin)), c.origin) : p;
        minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]);
        minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]);
        minZ = Math.min(minZ, q[2]); maxZ = Math.max(maxZ, q[2]);
      }
    }
  }
  if (!cubes || !Number.isFinite(minX)) return { amplitude: 14, period: 2 };
  // Two-panel wing construction: cube rotations mirrored in Y (e.g. ±45° membranes hinged at the
  // spine) fold nearly closed in Bedrock's flap — the reference GIFs close two-panel wings to a
  // thin edge. A single undivided mass (capes, tendrils) only sways.
  let pos = 0, neg = 0;
  for (const b of model.bones) {
    if (b.name !== boneName) continue;
    for (const c of b.cubes) {
      if (c.rotation[1] > 20) pos++;
      else if (c.rotation[1] < -20) neg++;
    }
  }
  const twoPanel = pos >= 2 && neg >= 2 && (pos + neg) / cubes > 0.6;
  const spanX = Math.max(1, Math.max(maxX, -minX)); // distance from the spine, rotated
  const spanY = Math.max(1, maxY - minY);
  const broad = spanX / (spanY + 4); // broad wings vs compact capes/tails
  // Broad wing spans flap wide (the reference GIFs fold two-panel wings almost closed);
  // compact pieces settle into a gentle sway.
  let amplitude = Math.max(8, Math.min(50, 10 + broad * 14));
  if (twoPanel) amplitude = Math.max(amplitude, 36);
  // Lighter (fewer-cube) pieces beat a little faster; heavy suits stay slow.
  const period = Math.max(1, Math.min(2.4, 0.9 + Math.log2(1 + cubes) * 0.14));
  return { amplitude: Math.round(amplitude * 10) / 10, period: Math.round(period * 20) / 20 };
}

/**
 * Synthesises the ambient Bedrock engine animation for a cosmetic, if its category gets one.
 * Returns null for categories whose motion is not engine-driven (everything except back pieces
 * today — observed on the reference set: wings flap, tendrils sway, tails undulate).
 */
export function synthesizeAmbientAnimation(cos: PersonaCosmetic, model: IrModel | undefined): IrAnimation | null {
  if (!model || cos.classification.category !== 'back') return null;
  if (cos.animations.some((a) => a.tracks.some((t) => model.bones.some((b) => b.name === t.bone)))) return null; // real animation present
  // Carrier bone: the bone with the most cubes (single-bone persona pieces put everything on it).
  let carrier: string | undefined;
  let best = -1;
  for (const b of model.bones) {
    if (b.cubes.length > best) { best = b.cubes.length; carrier = b.name; }
  }
  if (!carrier || best <= 0) return null;
  const { amplitude, period } = flapParams(model, carrier);
  // Symmetric open/close beat: angle = A·cos(2πt/T) sampled at quarter periods.
  const A = amplitude;
  const track: IrBoneTrack = {
    bone: carrier,
    rotation: [
      kf(0, [A, 0, 0]), kf(period / 4, [0, 0, 0]), kf(period / 2, [-A, 0, 0]),
      kf((3 * period) / 4, [0, 0, 0]), kf(period, [A, 0, 0]),
    ],
    position: [], scale: [],
  };
  return {
    name: 'ambient_flap',
    length: period,
    loop: true,
    overridePrevious: false,
    tracks: [track],
    convention: 'blockbench',
    warnings: ['Synthesised ambient animation: Bedrock animates this piece with its persona renderer (no animation file exists in the package). Java item models cannot animate while worn; this loop approximates the engine motion for the bbmodel export, the on-player preview and ModelEngine-style rigs.'],
  };
}

/** Samples an animation's rotation track for one bone at time t (degrees, Blockbench convention). */
export function sampleBoneRotation(anim: IrAnimation, bone: string, t: number): Vec3 | undefined {
  const tr = anim.tracks.find((x) => x.bone === bone);
  if (!tr || !tr.rotation.length) return undefined;
  const keys = tr.rotation;
  if (t <= keys[0].time) return keys[0].post;
  const last = keys[keys.length - 1];
  if (t >= last.time) return last.post;
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].time <= t) i++;
  const a = keys[i], b = keys[i + 1];
  const f = (t - a.time) / (b.time - a.time || 1);
  return [
    a.post[0] + (b.post[0] - a.post[0]) * f,
    a.post[1] + (b.post[1] - a.post[1]) * f,
    a.post[2] + (b.post[2] - a.post[2]) * f,
  ];
}

/** True when an animation's tracks reference the cosmetic's own bones (not the player rig). */
export function animatesModelBones(anim: IrAnimation, model: IrModel): boolean {
  return anim.tracks.some((t) => model.bones.some((b) => b.name === t.bone));
}

/**
 * Bakes a sampled bone animation into a clone of the model: bone rotations get the sampled
 * value added on top of their rest rotation, so every existing consumer (renderer, converter)
 * sees the posed geometry without knowing about animations.
 */
export function poseModel(model: IrModel, anim: IrAnimation, time: number): IrModel {
  const t = anim.loop === true ? ((time % anim.length) + anim.length) % anim.length : Math.min(time, anim.length);
  const clone = structuredClone(model);
  for (const b of clone.bones) {
    const r = sampleBoneRotation(anim, b.name, t);
    if (r) b.rotation = [b.rotation[0] + r[0], b.rotation[1] + r[1], b.rotation[2] + r[2]] as Vec3;
  }
  return clone;
}

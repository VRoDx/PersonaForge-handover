import { inflatedBox } from '../convert/javaModel.js';
import { round } from '../math/mat.js';
import type { Attachment, Classification, CosmeticCategory, IrModel, PersonaMetadata, Vec3 } from '../ir/types.js';

const PIECE_HINT: Record<string, CosmeticCategory> = {
  persona_head: 'head', persona_face_accessory: 'face', persona_back: 'back', persona_top: 'body',
  persona_bottom: 'legs', persona_feet: 'feet', persona_hand: 'arms', persona_emote: 'emote',
};

type Group = 'head' | 'torso' | 'arms' | 'legs';
const GROUP: Record<string, Group> = {
  head: 'head', body: 'torso', hip: 'torso', waist: 'torso', cape: 'torso',
  rightArm: 'arms', leftArm: 'arms', rightItem: 'arms', leftItem: 'arms', rightLeg: 'legs', leftLeg: 'legs',
};

export interface GeometryStats {
  bones: string[];
  /** Share of cube surface per body group. */
  share: Record<Group, number>;
  min: Vec3; max: Vec3; cubes: number;
}

export function geometryStats(model: IrModel): GeometryStats {
  const share: Record<Group, number> = { head: 0, torso: 0, arms: 0, legs: 0 };
  const bones = new Set<string>();
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  let total = 0, cubes = 0;
  for (const b of model.bones) {
    if (!b.cubes.length) continue;
    const sk = b.skeletonParent ?? 'root';
    bones.add(sk);
    for (const c of b.cubes) {
      cubes++;
      const d = [c.to[0] - c.from[0], c.to[1] - c.from[1], c.to[2] - c.from[2]];
      const area = d[0] * d[1] + d[1] * d[2] + d[0] * d[2] + 0.01;
      const g = GROUP[sk];
      if (g) share[g] += area;
      total += area;
      for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], c.from[i] - c.inflate); max[i] = Math.max(max[i], c.to[i] + c.inflate); }
    }
  }
  if (total > 0) for (const k of Object.keys(share) as Group[]) share[k] /= total;
  return { bones: [...bones].sort(), share, min, max, cubes };
}

/** Classifies a cosmetic from metadata, the persona bones its geometry hangs off, and its bounds. */
export function classify(meta: PersonaMetadata, model: IrModel | undefined, hasAnimations: boolean, textureRoles: string[]): Classification {
  const reasons: string[] = [];
  const hint = PIECE_HINT[meta.pieceType];
  if (meta.pieceType === 'persona_emote' || (hasAnimations && !model && !textureRoles.length)) {
    return { category: 'emote', confidence: 1, skeletonBones: [], reasons: [hasAnimations ? 'package contains animation data and no geometry' : 'piece_type persona_emote'] };
  }
  if (hint) reasons.push(`piece_type ${meta.pieceType} suggests ${hint}`);
  else reasons.push(`piece_type ${meta.pieceType} does not map to a single body part`);

  if (!model) {
    // Texture-only pieces: decide from metadata and which layers exist.
    let category: CosmeticCategory = hint ?? 'body';
    if (!hint) {
      const hasFace = textureRoles.includes('face_layer'), hasBody = textureRoles.includes('body_layer');
      category = hasFace && hasBody ? 'full_body' : hasFace ? 'head' : 'body';
      reasons.push(`texture layers present: ${textureRoles.join(', ') || 'none'}`);
    }
    reasons.push('no geometry in the package; classification rests on metadata only');
    return { category, confidence: hint ? 0.7 : 0.5, skeletonBones: [], reasons };
  }

  const st = geometryStats(model);
  reasons.push(`geometry attaches to persona bones: ${st.bones.join(', ') || 'none'}`);
  const groups = (Object.keys(st.share) as Group[]).filter((g) => st.share[g] > 0.04);
  let category: CosmeticCategory;
  let confidence = 0.6;

  const fromGroups = (): CosmeticCategory => {
    if (groups.length >= 3 || (groups.includes('torso') && groups.includes('legs')) || (groups.includes('head') && groups.includes('legs'))) return 'full_body';
    if (groups.includes('head') && groups.length === 1) return 'head';
    if (groups.includes('head') && st.share.head >= 0.5) return 'head';
    if (groups.includes('head')) return 'full_body';
    if (groups.includes('torso')) return 'body';
    if (groups.includes('arms')) return 'arms';
    if (groups.includes('legs')) return st.max[1] <= 7 ? 'feet' : 'legs';
    return 'body';
  };

  if (hint === 'back') {
    category = 'back'; confidence = 0.9;
    const behind = st.cubes > 0 && (st.min[2] + st.max[2]) / 2 > 0;
    reasons.push(behind ? 'bounds centre lies behind the torso (z > 0)' : 'bounds centre is not behind the torso; kept as back from metadata');
    if (behind) confidence = 0.97;
  } else if (hint) {
    const g = fromGroups();
    const compatible: Record<string, CosmeticCategory[]> = {
      head: ['head'], face: ['head'], body: ['body', 'arms'], legs: ['legs', 'feet'], feet: ['feet', 'legs'], arms: ['arms'],
    };
    // Persona metadata piece_type is sometimes simply wrong (e.g. trousers shipped as persona_dress).
    // When the geometry overwhelmingly wraps one limb group that implies a different armour slot, the
    // geometry wins: wearing trousers on the chest (or a shirt on the legs) looks broken in game.
    if (['body', 'arms'].includes(hint) && st.share.legs >= 0.55) {
      category = 'legs'; confidence = 0.8;
      reasons.push(`${Math.round(st.share.legs * 100)}% of the geometry wraps the legs, so the piece is worn as trousers despite piece_type ${meta.pieceType}`);
    } else if (['legs', 'feet'].includes(hint) && st.share.legs < 0.3 && st.share.torso >= 0.55) {
      category = 'body'; confidence = 0.8;
      reasons.push(`${Math.round(st.share.torso * 100)}% of the geometry wraps the torso, so the piece is worn as a shirt despite piece_type ${meta.pieceType}`);
    } else if (g === 'full_body' && groups.length >= 3) {
      category = 'full_body'; confidence = 0.75;
      reasons.push(`geometry spans ${groups.join(' + ')}, so it is treated as a full-body piece despite the piece_type`);
    } else {
      category = hint;
      confidence = compatible[hint]?.includes(g) ? 0.95 : 0.7;
      if (confidence < 0.9) reasons.push(`geometry suggests ${g}; metadata wins`);
    }
  } else {
    const flat = fromGroups();
    // Multi-zone pieces without a usable piece_type (persona_dress, persona_hood, ...) keep their
    // full-body classification unless one limb group clearly dominates: trousers labelled as a dress
    // are 80%+ legs and must be worn as trousers, not spread across slots by their minority zones.
    const dom = (Object.keys(st.share) as Group[]).reduce((a, b) => (st.share[b] > st.share[a] ? b : a), 'head' as Group);
    if (groups.length > 1 && st.share[dom] >= 0.6) {
      category = dom === 'torso' ? 'body' : dom === 'arms' ? 'arms' : dom === 'legs' ? (st.max[1] <= 7 ? 'feet' : 'legs') : 'head';
      confidence = 0.8;
      reasons.push(`surface share by body part: ${groups.map((g) => `${g} ${(st.share[g] * 100).toFixed(0)}%`).join(', ')}`);
      reasons.push(`${Math.round(st.share[dom] * 100)}% of the geometry sits on the ${dom}, so the piece follows that part instead of spreading across slots`);
    } else {
      category = flat;
      confidence = groups.length === 1 ? 0.85 : 0.7;
      reasons.push(`surface share by body part: ${groups.map((g) => `${g} ${(st.share[g] * 100).toFixed(0)}%`).join(', ')}`);
    }
    // A piece hanging off the body but sitting wholly behind it is a back accessory.
    if (category === 'body' && st.min[2] >= 1.5) { category = 'back'; reasons.push('all geometry lies behind the torso'); }
  }
  return { category, confidence, skeletonBones: st.bones, reasons };
}

export function autoAttachment(category: CosmeticCategory, model?: IrModel, opts?: { keepAuthoredPosition?: boolean }): Attachment {
  const base = { offset: [0, 0, 0] as Vec3, rotation: [0, 0, 0] as Vec3, scale: 1, source: 'auto' as const };
  const keep = opts?.keepAuthoredPosition === true;
  switch (category) {
    case 'head': case 'face':
      return { ...base, bone: 'head', pivot: [0, 24, 0], reasons: [`${category} cosmetics follow the head bone`] };
    case 'back': {
      /*
       * Java wears back pieces on the player's head slot (the convention of commercial wing/backpack packs):
       * display.head translates the model behind the torso, so the piece hugs the back and leans with the
       * body while sneaking. Many persona wings are authored at waist height, which reads as "dropped" on the
       * Java player (Java convention wears them centred on the upper back, just below the neck, with a clear
       * gap behind the body). The default therefore lifts low-authored pieces onto the upper back and pushes
       * every piece fully clear of the 2 px-deep torso, so nothing is swallowed by the body volume and the
       * piece reads from every angle its silhouette allows — wing tips wider than the torso stick out past
       * the shoulders and stay visible from the front. Java-source models already carry their authored
       * placement (display.head or the anchor fallback), so the automatic lift is skipped for them.
       */
      let dy = 0, dz = 0;
      const boxes = model ? model.bones.flatMap((b) => b.cubes.map(inflatedBox)) : [];
      if (!keep && boxes.length) {
        const minY = Math.min(...boxes.map((b) => b[0][1]));
        const maxY = Math.max(...boxes.map((b) => b[1][1]));
        const minZ = Math.min(...boxes.map((b) => b[0][2]));
        if (maxY < 26 && minY > 2) {
          const span = maxY - minY;
          const cap = span >= 20 ? 8 : 16;
          dy = Math.max(0, Math.min(round(26 - maxY, 2), cap));
        }
        // Clear the 2 px-deep torso completely: the whole piece must sit BEHIND the back surface
        // (z = +2), so it shows from every angle its silhouette allows — wing tips wider than the
        // torso stick out past the shoulders and stay visible from the front, exactly like Bedrock
        // renders persona wings. The old 6 px cap left deeply authored models intersecting the
        // body volume, which hid them from the front.
        dz = Math.max(0, round(2.75 - minZ, 2));
      }
      const reasons = keep
        ? ['back cosmetics follow the body; worn on the head slot behind the torso, so they lean with the body while sneaking',
           'the position was authored in the source model and is kept as-is; adjust offset / rotation / scale on the Inspector page if needed']
        : ['back cosmetics follow the body; worn on the head slot behind the torso, so they lean with the body while sneaking'];
      if (dy > 0 || dz > 0) reasons.push(`authored position sits low or inside the body, so the piece was raised onto the upper back and pushed clear of the torso (+${round(dy, 1)} y, +${round(dz, 1)} z); edit the attachment to adjust`);
      return { ...base, bone: 'body', pivot: [0, 24, 0], offset: [0, dy, dz], reasons };
    }
    case 'legs':
      return { ...base, bone: 'root', pivot: [0, 12, 0], reasons: ['leg pieces span both legs; anchored at the hip'] };
    case 'feet':
      return { ...base, bone: 'root', pivot: [0, 0, 0], reasons: ['foot pieces span both feet; anchored at the ground'] };
    case 'arms':
      return { ...base, bone: 'body', pivot: [0, 22, 0], reasons: ['arm pieces span both arms; anchored at the shoulders'] };
    case 'emote':
      return { ...base, bone: 'root', pivot: [0, 0, 0], reasons: ['emotes animate the whole player'] };
    default:
      return { ...base, bone: 'body', pivot: [0, 24, 0], reasons: [`${category} cosmetics follow the body bone`] };
  }
}

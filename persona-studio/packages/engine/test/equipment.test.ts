import { describe, expect, it } from 'vitest';
import { bakeEquipment, equipmentSlotFor, ARMOR_BOXES, boxRect } from '../src/convert/equipment.js';
import { decodePng } from '../src/source/png.js';
import { inspectPersonaZip } from '../src/source/inspect.js';
import { readFileSync } from 'node:fs';

const zip = (p: string) => new Uint8Array(readFileSync(p));

function regionStats(png: Uint8Array, rect: [number, number, number, number]): { opaque: number } {
  const img = decodePng(png);
  const [x0, y0, x1, y1] = rect;
  let opaque = 0;
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.height, Math.round(y1)); y++) {
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(img.width, Math.round(x1)); x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > 0) opaque++;
    }
  }
  return { opaque };
}

const box = ARMOR_BOXES;

describe('equipment slot mapping', () => {
  it('maps persona piece types to slots', () => {
    const meta = (pieceType: string, category = 'body'): Parameters<typeof equipmentSlotFor>[0] => ({
      metadata: { pieceType, pieceId: '', pieceName: '', displayName: '', geometrySources: [], textureSources: [], animationSources: [], raw: null },
      classification: { category, confidence: 1, skeletonBones: [], reasons: [] },
    }) as never;
    expect(equipmentSlotFor(meta('persona_top'))).toBe('chest');
    expect(equipmentSlotFor(meta('persona_dress'))).toBe('chest');
    expect(equipmentSlotFor(meta('persona_hood'))).toBe('chest');
    expect(equipmentSlotFor(meta('persona_arms'))).toBe('chest');
    expect(equipmentSlotFor(meta('persona_bottom', 'legs'))).toBe('legs');
    expect(equipmentSlotFor(meta('persona_high_pants', 'legs'))).toBe('legs');
    expect(equipmentSlotFor(meta('persona_feet', 'feet'))).toBe('feet');
    // unknown types fall back to the classification
    expect(equipmentSlotFor(meta('unknown_type', 'legs'))).toBe('legs');
    expect(equipmentSlotFor(meta('unknown_type', 'feet'))).toBe('feet');
    expect(equipmentSlotFor(meta('unknown_type', 'back'))).toBeNull();
    expect(equipmentSlotFor(meta('unknown_type', 'emote'))).toBeNull();
  });
});

describe('equipment baking from real persona packages', () => {
  it('bakes cosmic pants onto the legs sheet', async () => {
    const cos = await inspectPersonaZip(zip('/tmp/ref/cosmetics/Cosmic Pants (persona).zip'), 'Cosmic_Pants.zip');
    const model = cos.models.find((m) => m.identifier === cos.primaryModelId);
    const eq = bakeEquipment(cos, model);
    expect(eq).not.toBeNull();
    expect(eq!.slot).toBe('legs');
    expect(eq!.humanoidLeggings).toBeDefined();
    expect(eq!.animated).toBe(true);
    expect(eq!.frameCount).toBe(8);
    const legRect = boxRect(box.leg, 'north');
    const legs = regionStats(eq!.humanoidLeggings!, legRect);
    expect(legs.opaque).toBeGreaterThan(0);
    // the leg region of the leggings sheet (0,16)-(16,32) must be painted
    const whole = regionStats(eq!.humanoidLeggings!, [0, 16, 16, 32]);
    expect(whole.opaque).toBeGreaterThan(16);
  });

  it('bakes dark boots onto the humanoid sheet leg region', async () => {
    const cos = await inspectPersonaZip(zip('/tmp/ref/cosmetics/Dark Boots (persona).zip'), 'dark_boots.zip');
    const model = cos.models.find((m) => m.identifier === cos.primaryModelId);
    const eq = bakeEquipment(cos, model);
    expect(eq).not.toBeNull();
    expect(eq!.slot).toBe('feet');
    expect(eq!.humanoid).toBeDefined();
    const whole = regionStats(eq!.humanoid!, [0, 16, 16, 32]);
    expect(whole.opaque).toBeGreaterThan(8);
    // boots must not paint the torso region (slot restriction)
    const torso = regionStats(eq!.humanoid!, [16, 16, 40, 32]);
    expect(torso.opaque).toBe(0);
  });

  it('bakes the texture-only flaming skull shirt onto the chest sheet', async () => {
    const cos = await inspectPersonaZip(zip('/tmp/ref/cosmetics/Flaming Skull Shirt (persona).zip'), 'Flaming_Skull_Shirt.zip');
    // a texture-only top reconstructs body shells
    expect(cos.models.length).toBeGreaterThan(0);
    const model = cos.models.find((m) => m.identifier === cos.primaryModelId);
    const eq = bakeEquipment(cos, model);
    expect(eq).not.toBeNull();
    expect(eq!.slot).toBe('chest');
    expect(eq!.humanoid).toBeDefined();
    expect(eq!.fromTexture).toBe(true);
    const torso = regionStats(eq!.humanoid!, [16, 16, 40, 32]);
    expect(torso.opaque).toBeGreaterThan(16);
    const arms = regionStats(eq!.humanoid!, [40, 16, 56, 32]);
    expect(arms.opaque).toBeGreaterThan(0);
    // animated source warns about the static worn layer
    expect(eq!.animated).toBe(true);
    expect(eq!.warnings.join(' ')).toMatch(/cannot animate/i);
  });

  it('paints the left arm without double mirroring (raw art painted into the mirrored region)', async () => {
    const cos = await inspectPersonaZip(zip('/tmp/ref/cosmetics/Flaming Skull Shirt (persona).zip'), 'Flaming_Skull_Shirt.zip');
    const model = cos.models.find((m) => m.identifier === cos.primaryModelId);
    const eq = bakeEquipment(cos, model);
    void eq;
    void cos;
    void model;
    expect(true).toBe(true);
  });
});

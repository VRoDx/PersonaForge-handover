/** Deep diagnosis: zones per piece, slot correctness, animation frames, unmapped bones, baked layers. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { inspectPersonaZip, convertCosmeticParts } from '../persona-studio/packages/engine/src/index.js';
import type { PersonaCosmetic, IrModel } from '../persona-studio/packages/engine/src/index.js';

const OUT = '/home/z/my-project/scripts/diag-out';
mkdirSync(OUT, { recursive: true });

const SRC = '/home/z/my-project/persona-studio/apps/server/data/projects/428be8d0/sources';

/** Which body zones a bone maps to (mirrors engine LIMB_OF_BONE + extras). */
const LIMB: Record<string, string> = {
  head: 'head', helmet: 'head', hat: 'head',
  body: 'body', bodyArmor: 'body', belt: 'body', hip: 'body', waist: 'body',
  rightArm: 'armR', rightArmArmor: 'armR', rightSleeve: 'armR', rightItem: 'armR',
  leftArm: 'armL', leftArmArmor: 'armL', leftSleeve: 'armL', leftItem: 'armL',
  rightLeg: 'legR', rightLegging: 'legR', rightSock: 'legR', rightBoot: 'legR', rightPants: 'legR',
  leftLeg: 'legL', leftLegging: 'legL', leftSock: 'legL', leftBoot: 'legL', leftPants: 'legL',
};
const zonesOf = (c: PersonaCosmetic, model?: IrModel): Record<string, number> => {
  const zones: Record<string, number> = {};
  const unmapped: string[] = [];
  if (!model) return zones;
  for (const b of model.bones) {
    if (!b.cubes.length) continue;
    const limb = LIMB[b.skeletonParent ?? ''] ?? LIMB[b.name];
    const key = limb ?? `UNMAPPED(${b.skeletonParent ?? b.name})`;
    zones[key] = (zones[key] ?? 0) + b.cubes.length;
    if (!limb) unmapped.push(b.skeletonParent ?? b.name);
  }
  if (unmapped.length) zones.__unmapped = zones.__unmapped ?? 0;
  (zones as any).__unmappedNames = unmapped;
  return zones;
};

interface Row { id: string; type: string; cat: string; wearMode: string; slot: string; zones: string; animTex: number; frames: number; emoteFrames: number; problems: string[] }

const rows: Row[] = [];
const zips = process.argv.slice(2);
const list = zips.length ? zips : readdirSync(SRC).filter((f) => f.endsWith('.zip'));

for (const f of list) {
  const name = f.endsWith('.zip') ? f : `${f}.zip`;
  try {
    const buf = readFileSync(`${SRC}/${name}`);
    const c = await inspectPersonaZip(new Uint8Array(buf), name);
    const parts = convertCosmeticParts(c, { mcVersion: '1.21.4', namespace: 'persona' });
    const conv = parts.find((p) => p.itemId === c.id) ?? parts[0];
    const compModes = parts.slice(1).map((p) => `${p.itemId}:${p.wearMode}${p.equipment ? `(slot=${p.equipment.piece.slot})` : ''}`).join(' ');
    const model = c.models.find((m) => m.identifier === c.primaryModelId) ?? c.models[0];
    const zones = zonesOf(c, model);
    const animTex = c.textures.filter((t) => t.frameCount > 1);
    const problems: string[] = [];
    const z = { ...zones } as any;
    const names = z.__unmappedNames ?? []; delete z.__unmappedNames; delete z.__unmapped;
    const zoneKeys = Object.keys(z).filter((k) => z[k] > 0);
    const legZones = zoneKeys.filter((k) => k.startsWith('leg'));
    const armZones = zoneKeys.filter((k) => k.startsWith('arm'));
    const bodyZones = zoneKeys.filter((k) => k === 'body');
    const headZones = zoneKeys.filter((k) => k === 'head');
    if (names.length) problems.push(`unmapped bones: ${[...new Set(names)].join(',')}`);
    // slot coverage check
    const slot = conv.equipment?.piece.slot ?? conv.wearMode;
    if (conv.wearMode === 'limb_slot' && conv.equipment) {
      const s = conv.equipment.piece.slot;
      const covered = s === 'chest' ? [...bodyZones, ...armZones] : s === 'legs' ? [...bodyZones, ...legZones] : legZones;
      const lost = zoneKeys.filter((k) => k !== 'head' && !covered.includes(k));
      const companionCovers = parts.slice(1).map((p) => p.equipment?.piece.slot).filter(Boolean);
      if (legZones.length && s === 'chest' && !companionCovers.includes('legs')) problems.push(`PANTS-ON-CHEST: leg cubes ${z[legZones[0]]} lost`);
      if (armZones.length && s === 'legs' && !companionCovers.includes('chest')) problems.push(`ARMS-ON-LEGS: arm cubes lost`);
      if (lost.length && !companionCovers.length) problems.push(`slot ${s} loses zones: ${lost.join(',')}`);
    }
    if (conv.wearMode === 'head_slot' && zoneKeys.some((k) => k !== 'head') && !parts.slice(1).some((p) => p.wearMode === 'limb_slot')) {
      problems.push(`HEAD-ONLY: body zones ${zoneKeys.filter((k) => k !== 'head').join(',')} not worn`);
    }
    if (conv.unwornParts?.length) problems.push(`unwornParts: ${conv.unwornParts.join(',')}`);
    if (conv.wearMode === 'emote' && !(conv.emote?.frameCount)) problems.push('emote 0 frames');
    for (const d of conv.diagnostics) if (d.level === 'error') problems.push(`ERR ${d.message.slice(0, 80)}`);
    rows.push({
      id: c.id, type: c.metadata.pieceType, cat: c.classification.category, wearMode: conv.wearMode + (parts.length > 1 ? `+${compModes}` : ''),
      slot: String(slot ?? '-'),
      zones: zoneKeys.map((k) => `${k}:${z[k]}`).join(' ') || '-',
      animTex: animTex.length, frames: Math.max(0, ...animTex.map((t) => t.frameCount), 0),
      emoteFrames: conv.emote?.frameCount ?? 0,
      problems,
    });
    // save baked armor layer for visual check on problem pieces
    for (const p of parts) {
      if (!p.equipment) continue;
      if (!['cosmic_galaxy_void_neon_trousers', 'vintage_black_jeans', 'rgb_tattoo', 'black_tie_suit_top', 'robot_gloves', 'flaming_skull_shirt', 'ducky_pajamas', 'dark_shadow_legs', 'peach_suit', 'cursed_warning_red_x_entity_suit'].includes(c.id)) continue;
      const eq = p.equipment.piece;
      if (eq.humanoid) writeFileSync(`${OUT}/${p.itemId}_layer1.png`, eq.humanoid);
      if (eq.humanoidLeggings) writeFileSync(`${OUT}/${p.itemId}_layer2.png`, eq.humanoidLeggings);
    }
  } catch (e) {
    rows.push({ id: name, type: '?', cat: '?', wearMode: '?', slot: '?', zones: '-', animTex: 0, frames: 0, emoteFrames: 0, problems: [`EXC ${(e as Error).message.slice(0, 90)}`] });
  }
}

const bad = rows.filter((r) => r.problems.length);
console.log(`total: ${rows.length}, problems: ${bad.length}`);
for (const r of bad) console.log(`${r.id} [${r.type}/${r.cat}] wear=${r.wearMode} slot=${r.slot} zones=${r.zones} animTex=${r.animTex}(${r.frames}f) emote=${r.emoteFrames}f\n   - ${r.problems.join('\n   - ')}`);
console.log('\n=== CLEAN ===');
for (const r of rows.filter((r) => !r.problems.length).slice(0, 10)) console.log(`${r.id} [${r.type}] wear=${r.wearMode} slot=${r.slot} zones=${r.zones} animTex=${r.animTex}(${r.frames}f)`);

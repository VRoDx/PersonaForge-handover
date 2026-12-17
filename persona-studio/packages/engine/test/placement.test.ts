import { describe, expect, it } from 'vitest';
import {
  convertCosmetic, fillDeadFaces, inspectUpload, writeZip, type IrCube, type IrModel, type JavaModel, type PersonaCosmetic, type Vec3,
} from '../src/index.js';
import { displayRotationMatrix, elementRotationMatrix, inflatedBox } from '../src/convert/javaModel.js';
import { add, apply, eulerZYX, sub } from '../src/math/mat.js';
import { collectQuads, renderQuads } from '../src/render/rasterizer.js';
import { findBundle, loadBundle, solidPng, syntheticHat, syntheticWing } from './helpers.js';

/*
 * Independent copy of the vanilla transform chain (1.21.4 and 26.3 client code):
 *   ItemTransform.apply:        v = Rxyz · (s ∘ (p − 8)) + t                      (model units)
 *   CustomHeadLayer:            centre 0.25 block above the head pivot, 0.625 block per 16 units, no mirroring
 *   player:                     drawn at 0.9375; "px" here are player-model pixels (neck at 24)
 * Back pieces wear the same head-slot chain: display.head translates the model behind the torso.
 */
const ANCHORS = {
  head_slot: { centre: [0, 24 + 4, 0] as Vec3, pxPerUnit: 0.625 },
};

function corners(from: Vec3, to: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < 8; i++) out.push([i & 1 ? to[0] : from[0], i & 2 ? to[1] : from[1], i & 4 ? to[2] : from[2]]);
  return out;
}

/** World-space (player px) corners of every element of an exported model worn in `mode`. */
function wornCorners(model: JavaModel, mode: keyof typeof ANCHORS): Vec3[][] {
  const d = model.display.head!;
  const R = displayRotationMatrix(d.rotation ?? [0, 0, 0]);
  const s = d.scale ?? [1, 1, 1], t = d.translation ?? [0, 0, 0];
  const a = ANCHORS[mode];
  return model.elements.map((e) => corners(e.from, e.to).map((p) => {
    let q = p;
    if (e.rotation) q = add(apply(elementRotationMatrix(e.rotation), sub(p, e.rotation.origin)), e.rotation.origin);
    const v = add(apply(R, [(q[0] - 8) * s[0], (q[1] - 8) * s[1], (q[2] - 8) * s[2]]), t);
    return [a.centre[0] + v[0] * a.pxPerUnit, a.centre[1] + v[1] * a.pxPerUnit, a.centre[2] + v[2] * a.pxPerUnit] as Vec3;
  }));
}

function sourceCorners(c: IrCube): Vec3[] {
  const [from, to] = inflatedBox(c);
  const R = eulerZYX(c.rotation);
  return corners(from, to).map((p) => add(apply(R, sub(p, c.origin)), c.origin));
}

/** Largest distance from any worn corner to its nearest corner of the best-matching source cube. */
function placementError(cos: PersonaCosmetic, mc: string): { error: number; elements: number } {
  const conv = convertCosmetic(cos, { mcVersion: mc, namespace: 'persona' });
  if (!conv.wearable || conv.wearMode !== 'head_slot') return { error: 0, elements: 0 };
  const model = cos.models.find((m) => m.identifier === cos.primaryModelId)!;
  // The contract: the piece lands on its source geometry plus the auto attachment offset (the default
  // upper-back lift for back pieces; [0,0,0] for everything else).
  const off = cos.attachment.offset;
  const src = model.bones.flatMap((b) => b.cubes.map((c) => sourceCorners(c).map((p) => add(p, off))));
  let worst = 0;
  for (const el of wornCorners(conv.wearable.model, conv.wearMode)) {
    let best = Infinity;
    for (const sc of src) {
      let err = 0;
      for (const p of el) {
        let near = Infinity;
        for (const q of sc) near = Math.min(near, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        err = Math.max(err, near);
        if (err >= best) break;
      }
      best = Math.min(best, err);
    }
    worst = Math.max(worst, best);
  }
  return { error: worst, elements: conv.wearable.model.elements.length };
}

describe('placement through the vanilla transform chain', () => {
  it('places a synthetic hat exactly on 1.21.11 and within the documented error on 1.21.4', async () => {
    const [hat] = (await inspectUpload(await syntheticHat(), 'Test Hat (persona).zip')).cosmetics;
    expect(placementError(hat, '1.21.11').error).toBeLessThan(2e-3);
    const legacy = convertCosmetic(hat, { mcVersion: '1.21.4', namespace: 'persona' });
    // the 30° and the three-axis cubes cannot be exact with 22.5° single-axis rotations
    expect(legacy.wearable!.stats.approximatedRotations).toBe(2);
    expect(legacy.wearable!.stats.exactRotations).toBe(3);
    expect(placementError(hat, '1.21.4').error).toBeLessThan(legacy.wearable!.stats.maxRotationErrorPx + 2e-3);
    const free = convertCosmetic(hat, { mcVersion: '1.21.6', namespace: 'persona' });
    expect(free.wearable!.stats.approximatedRotations).toBe(1);
  });

  it('lifts a low-authored wing onto the upper back on 1.21.11', async () => {
    const [wing] = (await inspectUpload(await syntheticWing(), 'Test Wings (persona).zip')).cosmetics;
    expect(wing.classification.category).toBe('back');
    // authored cubes sit at y 10..18, z 2..3: the default lifts +8 y to reach the upper back and +1 z to clear the torso
    expect(wing.attachment.offset).toEqual([0, 8, 1]);
    const r = placementError(wing, '1.21.11');
    expect(r.elements).toBeGreaterThan(0);
    expect(r.error).toBeLessThan(2e-3);
    // the worn geometry must now span the upper back and clear the body from every view
    const conv = convertCosmetic(wing, { mcVersion: '1.21.11', namespace: 'persona' });
    const worn = wornCorners(conv.wearable!.model, 'head_slot').flat();
    const ys = worn.map((p) => p[1]), zs = worn.map((p) => p[2]);
    expect(Math.max(...ys)).toBeCloseTo(26, 0);
    expect(Math.min(...ys)).toBeCloseTo(18, 0);
    expect(Math.min(...zs)).toBeGreaterThanOrEqual(3 - 1e-6);
  });

  it('leaves a correctly authored tall back piece where it is', async () => {
    const files = new Map<string, Uint8Array | string>();
    files.set('pack.meta.json', JSON.stringify({ piece_id: 'p', piece_name: 'pack', piece_type: 'persona_back', geometry_sources: [{ body_size: 'medium', geometry: 'geometry.pack', texture: 'pack.png' }] }));
    files.set('pack.geometry.json', JSON.stringify({ format_version: '1.8.0', 'geometry.pack': { bones: [{ name: 'body', parent: 'root', cubes: [{ origin: [-5, 12, 4], size: [10, 16, 3], uv: { north: { uv: [0, 0], uv_size: [4, 4] } } }] }] } }));
    files.set('pack.png', solidPng(16, 16));
    const [pack] = (await inspectUpload(await writeZip(files), 'Pack (persona).zip')).cosmetics;
    expect(pack.attachment.offset).toEqual([0, 0, 0]);
  });

  it('honours manual attachment overrides', async () => {
    const [hat] = (await inspectUpload(await syntheticHat(), 'Test Hat (persona).zip')).cosmetics;
    const base = convertCosmetic(hat, { mcVersion: '1.21.11', namespace: 'persona' }).wearable!.model;
    const moved = convertCosmetic(hat, { mcVersion: '1.21.11', namespace: 'persona', overrides: { [hat.id]: { offset: [1, 2, -3], scale: 1.5, rotation: [0, 90, 0] } } }).wearable!.model;
    const a = wornCorners(base, 'head_slot'), b = wornCorners(moved, 'head_slot');
    const R = eulerZYX([0, 90, 0]);
    let worst = 0;
    a.forEach((el, i) => el.forEach((p, j) => {
      const exp = add(add(apply(R, [(p[0] - 0) * 1.5, (p[1] - 24) * 1.5, p[2] * 1.5]), [0, 24, 0]), [1, 2, -3]);
      const q = b[i][j];
      worst = Math.max(worst, Math.hypot(exp[0] - q[0], exp[1] - q[1], exp[2] - q[2]));
    }));
    expect(worst).toBeLessThan(5e-3);
  });

  describe.skipIf(!findBundle())('real bundle', () => {
    for (const mc of ['1.21.4', '1.21.6', '1.21.11', '26.3']) {
      it(`every wearable lands on its source geometry (${mc})`, async () => {
        const all = await loadBundle();
        let wearables = 0;
        for (const c of all) {
          const r = placementError(c, mc);
          if (!r.elements) continue;
          wearables++;
          expect(r.error, `${c.id} @ ${mc}`).toBeLessThan(2e-3);
        }
        expect(wearables).toBe(38);
      });
    }
  });
});

/** Rebuilds an IR model from an exported Java model so that both can be rendered and compared. */
function javaToIr(model: JavaModel, cos: PersonaCosmetic, centre: Vec3, k: number): IrModel {
  const keyToTex = new Map(Object.entries(model.textures).filter(([key]) => key !== 'particle').map(([key, path]) => [`#${key}`, cos.textures.find((t) => path.endsWith(`/${t.id}`))!]));
  const back = (p: Vec3): Vec3 => [centre[0] + (p[0] - 8) / k, centre[1] + (p[1] - 8) / k, centre[2] + (p[2] - 8) / k];
  const cubes: IrCube[] = model.elements.map((e, i) => {
    const faces: IrCube['faces'] = {};
    for (const [f, face] of Object.entries(e.faces)) {
      const t = keyToTex.get(face!.texture)!;
      faces[f as keyof IrCube['faces']] = { uv: face!.uv.map((v, j) => (v * (j % 2 ? t.frameHeight : t.frameWidth)) / 16) as [number, number, number, number], texture: t.id, rotation: face!.rotation };
    }
    let rotation: Vec3 = [0, 0, 0], origin: Vec3 = [0, 0, 0];
    if (e.rotation) {
      origin = back(e.rotation.origin);
      rotation = 'axis' in e.rotation ? (e.rotation.axis === 'x' ? [e.rotation.angle, 0, 0] : e.rotation.axis === 'y' ? [0, e.rotation.angle, 0] : [0, 0, e.rotation.angle]) : [e.rotation.x, e.rotation.y, e.rotation.z];
    }
    return { id: `e${i}`, name: e.name ?? '', from: back(e.from), to: back(e.to), origin, rotation, inflate: 0, mirror: false, faces };
  });
  return { identifier: 'java', textureWidth: 16, textureHeight: 16, textureId: '', provenance: 'original', bones: [{ id: 'b', name: 'b', pivot: [0, 0, 0], rotation: [0, 0, 0], cubes, children: [] }] };
}

function renderDiff(cos: PersonaCosmetic, mc: string, tamper?: (m: JavaModel) => void): number {
  const conv = convertCosmetic(cos, { mcVersion: mc, namespace: 'persona' });
  const res = conv.wearable ?? conv.display;
  if (!res) return 0;
  const src = cos.models.find((m) => m.identifier === cos.primaryModelId)!;
  const headOnly = conv.wearMode === 'head_slot' && conv.unwornParts.length > 0;
  const model = structuredClone(res.model);
  tamper?.(model);
  const rebuilt = javaToIr(model, cos, res.centre, res.unitsPerPx);
  // The converter fills dead inner faces (empty on every frame) from their opposite; the source render
  // gets the same treatment so the comparison validates placement, not the deliberate fill.
  const filledSrc = structuredClone(src);
  fillDeadFaces(filledSrc, cos.textures);
  let total = 0, n = 0;
  for (const view of [{ yaw: 30, pitch: 20 }, { yaw: 200, pitch: -15 }, { yaw: 100, pitch: 60 }]) {
    const qa = collectQuads(filledSrc, cos.textures, { includeBone: headOnly ? (_n, sp) => !sp || sp === 'head' : undefined });
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (const q of qa) for (const p of q.p) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
    const opts = { ...view, size: 96, supersample: 1, bounds: [min, max] as [Vec3, Vec3] };
    const a = renderQuads(qa, opts), b = renderQuads(collectQuads(rebuilt, cos.textures), opts);
    for (let i = 0; i < a.data.length; i++) { total += Math.abs(a.data[i] - b.data[i]); n++; }
  }
  return total / n;
}

describe('exported models render like the source', () => {
  it('synthetic hat matches on 1.21.11 and a UV mistake is caught', async () => {
    const [hat] = (await inspectUpload(await syntheticHat(), 'Test Hat (persona).zip')).cosmetics;
    expect(renderDiff(hat, '1.21.11')).toBeLessThan(0.5);
    const broken = renderDiff(hat, '1.21.11', (m) => { for (const e of m.elements) for (const f of Object.values(e.faces)) f!.rotation = ((f!.rotation ?? 0) + 90) % 360; });
    expect(broken).toBeGreaterThan(1);
  });

  describe.skipIf(!findBundle())('real bundle', () => {
    it('every converted model matches its source render on 1.21.4 (exact cube remaps incl. UV rotation)', async () => {
      const all = await loadBundle();
      for (const c of all) expect(renderDiff(c, '1.21.4'), c.id).toBeLessThan(0.6);
    }, 120_000);
  });
});

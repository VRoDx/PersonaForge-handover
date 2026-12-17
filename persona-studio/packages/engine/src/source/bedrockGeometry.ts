import type { ArmSize, BodySize, Diagnostic, FaceName, IrBone, IrCube, IrFace, IrModel, Vec3 } from '../ir/types.js';

/** Persona skeleton in IR space (Blockbench px; the player's right arm is at +X). */
export const SKELETON: Record<string, { parent?: string; pivot: Vec3 }> = {
  root: { pivot: [0, 0, 0] },
  hip: { parent: 'root', pivot: [0, 12, 0] },
  waist: { parent: 'root', pivot: [0, 12, 0] },
  body: { parent: 'hip', pivot: [0, 24, 0] },
  head: { parent: 'body', pivot: [0, 24, 0] },
  rightArm: { parent: 'body', pivot: [5, 22, 0] },
  leftArm: { parent: 'body', pivot: [-5, 22, 0] },
  rightLeg: { parent: 'root', pivot: [1.9, 12, 0] },
  leftLeg: { parent: 'root', pivot: [-1.9, 12, 0] },
  rightItem: { parent: 'rightArm', pivot: [6, 15, -1] },
  leftItem: { parent: 'leftArm', pivot: [-6, 15, -1] },
  cape: { parent: 'body', pivot: [0, 24, 3] },
};
export const HEAD_BONES = new Set(['head']);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const vec = (v: unknown, d: Vec3): Vec3 => (Array.isArray(v) && v.length >= 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [v[0], v[1], v[2]] : d);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function boxUvFaces(u: number, v: number, size: Vec3, mirror: boolean, tex: string): Partial<Record<FaceName, IrFace>> {
  const [w, h, d] = size.map((s) => Math.floor(Math.abs(s) + 1e-6));
  const f: Record<FaceName, [number, number, number, number]> = {
    east: [u, v + d, u + d, v + d + h],
    north: [u + d, v + d, u + d + w, v + d + h],
    west: [u + d + w, v + d, u + d + w + d, v + d + h],
    south: [u + d + w + d, v + d, u + d + w + d + w, v + d + h],
    up: [u + d + w, v + d, u + d, v],
    down: [u + d + w + w, v, u + d + w, v + d],
  };
  if (mirror) {
    const e = f.east; f.east = f.west; f.west = e;
    for (const k of Object.keys(f) as FaceName[]) f[k] = [f[k][2], f[k][1], f[k][0], f[k][3]];
  }
  const out: Partial<Record<FaceName, IrFace>> = {};
  for (const k of Object.keys(f) as FaceName[]) out[k] = { uv: f[k], texture: tex };
  return out;
}

function parseCube(raw: Record<string, unknown>, id: string, name: string, boneMirror: boolean, tex: string, diags: Diagnostic[]): IrCube | null {
  const origin = vec(raw.origin, [NaN, NaN, NaN]);
  const size = vec(raw.size, [NaN, NaN, NaN]);
  if (origin.some(Number.isNaN) || size.some(Number.isNaN)) {
    diags.push({ level: 'warning', code: 'geometry.cube_invalid', message: `Cube ${id} has no valid origin/size and was skipped` });
    return null;
  }
  // Bedrock X is mirrored relative to Blockbench/Java.
  const x0 = -(origin[0] + size[0]), x1 = -origin[0];
  const from: Vec3 = [Math.min(x0, x1), Math.min(origin[1], origin[1] + size[1]), Math.min(origin[2], origin[2] + size[2])];
  const to: Vec3 = [Math.max(x0, x1), Math.max(origin[1], origin[1] + size[1]), Math.max(origin[2], origin[2] + size[2])];
  const centre: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
  const pv = raw.pivot !== undefined ? vec(raw.pivot, [0, 0, 0]) : null;
  const rot = vec(raw.rotation, [0, 0, 0]);
  const mirror = typeof raw.mirror === 'boolean' ? raw.mirror : boneMirror;
  let faces: Partial<Record<FaceName, IrFace>> = {};
  if (Array.isArray(raw.uv)) {
    faces = boxUvFaces(num(raw.uv[0]), num(raw.uv[1]), size, mirror, tex);
  } else if (isObj(raw.uv)) {
    for (const key of ['north', 'east', 'south', 'west', 'up', 'down'] as FaceName[]) {
      const f = raw.uv[key];
      if (!isObj(f) || !Array.isArray(f.uv)) continue;
      const u = num(f.uv[0]), v = num(f.uv[1]);
      const us = Array.isArray(f.uv_size) ? num(f.uv_size[0]) : key === 'east' || key === 'west' ? Math.abs(size[2]) : Math.abs(size[0]);
      const vs = Array.isArray(f.uv_size) ? num(f.uv_size[1]) : key === 'up' || key === 'down' ? Math.abs(size[2]) : Math.abs(size[1]);
      let uv: [number, number, number, number] = [u, v, u + us, v + vs];
      // Same as Blockbench's Bedrock importer: up/down are stored rotated by 180 degrees.
      if (key === 'up' || key === 'down') uv = [uv[2], uv[3], uv[0], uv[1]];
      const face: IrFace = { uv, texture: tex };
      const r = num(f.uv_rotation);
      if (r) face.rotation = ((Math.round(r / 90) * 90) % 360 + 360) % 360;
      faces[key] = face;
    }
  }
  return {
    id, name, from, to,
    origin: pv ? [-pv[0], pv[1], pv[2]] : centre,
    rotation: [-rot[0] || 0, -rot[1] || 0, rot[2] || 0],
    inflate: num(raw.inflate), mirror, faces,
  };
}

export interface ParsedGeometry { identifier: string; model: IrModel }

/** Parses every geometry in a Bedrock geometry document (legacy 1.8 "geometry.x" keys and 1.12+ "minecraft:geometry"). */
export function parseBedrockGeometry(doc: unknown, file: string, diags: Diagnostic[]): ParsedGeometry[] {
  const out: ParsedGeometry[] = [];
  if (!isObj(doc)) {
    diags.push({ level: 'error', code: 'json.invalid', message: `${file} is not a JSON object` });
    return out;
  }
  const entries: Array<{ id: string; desc: Record<string, unknown>; bones: unknown }> = [];
  if (Array.isArray(doc['minecraft:geometry'])) {
    for (const g of doc['minecraft:geometry']) {
      if (!isObj(g)) continue;
      const d = isObj(g.description) ? g.description : {};
      entries.push({ id: String(d.identifier ?? 'geometry.unknown'), desc: { texturewidth: d.texture_width, textureheight: d.texture_height }, bones: g.bones });
    }
  }
  for (const [k, v] of Object.entries(doc)) {
    if (k.startsWith('geometry.') && isObj(v)) entries.push({ id: k.split(':')[0], desc: v, bones: v.bones });
  }
  for (const e of entries) {
    const bones: IrBone[] = [];
    const used = new Set<string>();
    const rawBones = Array.isArray(e.bones) ? e.bones : [];
    for (const rb of rawBones) {
      if (!isObj(rb) || typeof rb.name !== 'string') {
        diags.push({ level: 'warning', code: 'geometry.bone_invalid', message: `${e.id}: a bone without a name was skipped` });
        continue;
      }
      let id = rb.name;
      for (let n = 2; used.has(id); n++) id = `${rb.name}_${n}`;
      used.add(id);
      const cubes: IrCube[] = [];
      const rawCubes = Array.isArray(rb.cubes) ? rb.cubes : [];
      rawCubes.forEach((rc, i) => {
        if (!isObj(rc)) return;
        const c = parseCube(rc, `${id}#${i}`, rawCubes.length > 1 ? `${rb.name}_${i + 1}` : rb.name as string, rb.mirror === true, '', diags);
        if (c) cubes.push(c);
      });
      const rot = vec(rb.rotation, [0, 0, 0]);
      const bone: IrBone = {
        id, name: rb.name, parent: typeof rb.parent === 'string' ? rb.parent : undefined,
        pivot: [0, 0, 0], rotation: [-rot[0] || 0, -rot[1] || 0, rot[2] || 0], cubes, children: [],
        provenance: 'original',
      };
      if (rb.pivot !== undefined) { const p = vec(rb.pivot, [0, 0, 0]); bone.pivot = [-p[0] || 0, p[1], p[2]]; (bone as IrBone & { _hasPivot?: boolean })._hasPivot = true; }
      bones.push(bone);
    }
    const byName = new Map(bones.map((b) => [b.name, b]));
    for (const b of bones) {
      // Walk up to the persona skeleton bone this bone follows.
      let cur: IrBone | undefined = b;
      const seen = new Set<string>();
      let sk: string | undefined;
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        if (SKELETON[cur.name]) { sk = cur.name; break; }
        if (!cur.parent) break;
        if (SKELETON[cur.parent] && !byName.has(cur.parent)) { sk = cur.parent; break; }
        cur = byName.get(cur.parent);
      }
      b.skeletonParent = sk;
      const tagged = b as IrBone & { _hasPivot?: boolean };
      if (!tagged._hasPivot && sk) b.pivot = [...SKELETON[sk].pivot];
      delete tagged._hasPivot;
      if (b.parent) {
        const p = byName.get(b.parent);
        if (p) p.children.push(b.id);
        else if (!SKELETON[b.parent]) diags.push({ level: 'warning', code: 'geometry.parent_missing', message: `${e.id}: bone ${b.name} refers to unknown parent ${b.parent}` });
      }
    }
    if (!bones.some((b) => b.cubes.length)) diags.push({ level: 'warning', code: 'geometry.empty', message: `${e.id} has no cubes` });
    out.push({
      identifier: e.id,
      model: {
        identifier: e.id, textureWidth: num(e.desc.texturewidth, 0), textureHeight: num(e.desc.textureheight, 0),
        bones, textureId: '', provenance: 'original',
      },
    });
  }
  return out;
}

export function guessVariant(identifier: string): { bodySize?: BodySize; armSize?: ArmSize } {
  const parts = identifier.toLowerCase().split(/[._]/);
  const bodySize = (['smaller', 'small', 'medium', 'tall'] as BodySize[]).find((s) => parts.includes(s));
  const armSize = (['slim', 'wide'] as ArmSize[]).find((s) => parts.includes(s));
  return { bodySize, armSize };
}

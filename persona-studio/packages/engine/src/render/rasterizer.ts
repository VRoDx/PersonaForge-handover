import type { FaceName, IrModel, IrTexture, Vec3 } from '../ir/types.js';
import { FACE_NAMES } from '../ir/types.js';
import { faceCorners, inflatedBox } from '../convert/javaModel.js';
import { add, apply, cross, dot, eulerZYX, norm, sub, type Mat3 } from '../math/mat.js';
import { decodePng, encodePng, newImage, type RgbaImage } from '../source/png.js';

export interface IconOptions {
  size?: number;
  /** Degrees around Y; 0 looks at the front of the player (from -Z). */
  yaw?: number;
  /** Degrees above the horizon. */
  pitch?: number;
  /** Light direction (pointing from the light), and intensity multipliers. */
  light?: Vec3;
  ambient?: number;
  diffuse?: number;
  /** Padding fraction around the model. */
  padding?: number;
  supersample?: number;
  /** Animation frame of the textures to render. */
  frame?: number;
  /** Bones to include (default all). */
  includeBone?: (name: string, skeletonParent?: string) => boolean;
  /** Fixed world-space framing [min, max] instead of fitting to the quads. */
  bounds?: [Vec3, Vec3];
}

export interface Quad {
  p: [Vec3, Vec3, Vec3, Vec3];
  uv?: [number, number][];
  tex?: RgbaImage;
  /** Flat colour for untextured quads. */
  color?: [number, number, number, number];
  normal: Vec3;
}

const imageCache = new WeakMap<Uint8Array, RgbaImage>();
export function textureImage(t: IrTexture): RgbaImage {
  let img = imageCache.get(t.png);
  if (!img) { img = decodePng(t.png); imageCache.set(t.png, img); }
  return img;
}

const NORMALS: Record<FaceName, Vec3> = { north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };

/** Point transform applied to every vertex (e.g. attachment override or an emote pose). */
export type PointTransform = { m: Mat3; apply: (p: Vec3) => Vec3 };

/** Turns the cubes of a model into textured world-space quads. */
export function collectQuads(model: IrModel, textures: IrTexture[], opts: IconOptions = {}, xf?: PointTransform): Quad[] {
  const quads: Quad[] = [];
  const texById = new Map(textures.map((t) => [t.id, t]));
  const byName = new Map(model.bones.map((b) => [b.name, b]));
  for (const b of model.bones) {
    if (opts.includeBone && !opts.includeBone(b.name, b.skeletonParent)) continue;
    const chain: Array<{ R: Mat3; pivot: Vec3 }> = [];
    for (let cur: typeof b | undefined = b, g = 0; cur && g < 32; cur = cur.parent ? byName.get(cur.parent) : undefined, g++) {
      if (cur.rotation.some((v) => Math.abs(v) > 1e-6)) chain.push({ R: eulerZYX(cur.rotation), pivot: cur.pivot });
    }
    for (const c of b.cubes) {
      const [a, bb] = inflatedBox(c);
      const R = eulerZYX(c.rotation);
      const place = (p: Vec3): Vec3 => {
        let q = add(apply(R, sub(p, c.origin)), c.origin);
        for (const l of chain) q = add(apply(l.R, sub(q, l.pivot)), l.pivot);
        return xf ? xf.apply(q) : q;
      };
      const dir = (n: Vec3): Vec3 => {
        let q = apply(R, n);
        for (const l of chain) q = apply(l.R, q);
        return xf ? norm(apply(xf.m, q)) : q;
      };
      for (const f of FACE_NAMES) {
        const face = c.faces[f];
        if (!face) continue;
        const t = texById.get(face.texture);
        if (!t) continue;
        const frame = Math.min(Math.max(0, opts.frame ?? 0), t.frameCount - 1);
        const fx = (frame % t.layout.columns) * t.frameWidth, fy = Math.floor(frame / t.layout.columns) * t.frameHeight;
        const [u1, v1, u2, v2] = face.uv;
        const corners: [number, number][] = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]];
        const k = (((face.rotation ?? 0) / 90) % 4 + 4) % 4;
        const uv = [0, 1, 2, 3].map((i) => { const c2 = corners[((i - k) % 4 + 4) % 4]; return [fx + c2[0], fy + c2[1]] as [number, number]; });
        const p = faceCorners(f, a, bb).map(place) as [Vec3, Vec3, Vec3, Vec3];
        quads.push({ p, uv, tex: textureImage(t), normal: dir(NORMALS[f]) });
      }
    }
  }
  return quads;
}

/** Flat-coloured box, optionally posed. */
export function boxQuads(from: Vec3, to: Vec3, color: [number, number, number, number], xf?: PointTransform): Quad[] {
  return FACE_NAMES.map((f) => ({
    p: faceCorners(f, from, to).map((p) => (xf ? xf.apply(p) : p)) as [Vec3, Vec3, Vec3, Vec3],
    color, normal: xf ? norm(apply(xf.m, NORMALS[f])) : NORMALS[f],
  }));
}

/** Orthographic z-buffered renderer with nearest-neighbour texturing and alpha cutout/blend. */
export function renderQuads(quads: Quad[], opts: IconOptions = {}): RgbaImage {
  const size = Math.max(8, Math.min(1024, Math.round(opts.size ?? 128)));
  const ss = Math.max(1, Math.min(4, Math.round(opts.supersample ?? (size <= 256 ? 3 : 2))));
  const W = size * ss;
  const yaw = ((opts.yaw ?? 25) * Math.PI) / 180;
  const pitch = ((opts.pitch ?? 20) * Math.PI) / 180;
  // Camera sits in front of the player (-Z), orbiting by yaw/pitch.
  const fwd = norm([-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]);
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const light = norm(opts.light ?? [-0.4, -0.8, 0.45]);
  const ambient = opts.ambient ?? 0.45;
  const diffuse = opts.diffuse ?? 0.65;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const fitPoints: Vec3[] = [];
  if (opts.bounds) {
    const [a, b] = opts.bounds;
    for (let i = 0; i < 8; i++) fitPoints.push([i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
  } else for (const q of quads) fitPoints.push(...q.p);
  for (const p of fitPoints) {
    const x = dot(p, right), y = dot(p, up);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const out = newImage(W, W);
  if (!quads.length || !Number.isFinite(minX)) return downsample(out, ss);
  const pad = opts.padding ?? 0.08;
  const span = Math.max(maxX - minX, maxY - minY, 1e-3);
  const scale = (W * (1 - 2 * pad)) / span;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const depth = new Float32Array(W * W).fill(Infinity);

  type V = { x: number; y: number; z: number; u: number; v: number };
  const tri = (a: V, b: V, c: V, q: Quad, shade: number) => {
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), x1 = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), y1 = Math.min(W - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < 1e-9) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
      const w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
      const z = w0 * a.z + w1 * b.z + w2 * c.z;
      const i = y * W + x;
      if (z >= depth[i]) continue;
      let r: number, g: number, bl: number, al: number;
      if (q.tex) {
        const tu = w0 * a.u + w1 * b.u + w2 * c.u, tv = w0 * a.v + w1 * b.v + w2 * c.v;
        const tx = Math.min(q.tex.width - 1, Math.max(0, Math.floor(tu))), ty = Math.min(q.tex.height - 1, Math.max(0, Math.floor(tv)));
        const s = (ty * q.tex.width + tx) * 4;
        r = q.tex.data[s]; g = q.tex.data[s + 1]; bl = q.tex.data[s + 2]; al = q.tex.data[s + 3];
      } else [r, g, bl, al] = q.color!;
      if (al < 26) continue;
      const d = i * 4;
      if (al >= 250) {
        depth[i] = z;
        out.data[d] = r * shade; out.data[d + 1] = g * shade; out.data[d + 2] = bl * shade; out.data[d + 3] = 255;
      } else {
        // translucent: blend over what is already there without writing depth
        const f = al / 255, da = out.data[d + 3] / 255;
        out.data[d] = r * shade * f + out.data[d] * (1 - f);
        out.data[d + 1] = g * shade * f + out.data[d + 1] * (1 - f);
        out.data[d + 2] = bl * shade * f + out.data[d + 2] * (1 - f);
        out.data[d + 3] = 255 * (f + da * (1 - f));
      }
    }
  };
  // Opaque geometry first (far to near is irrelevant with a z-buffer), translucent texels blend on top.
  const order = quads.map((q) => ({ q, z: (dot(q.p[0], fwd) + dot(q.p[2], fwd)) / 2 })).sort((a, b) => b.z - a.z);
  for (const { q } of order) {
    const facing = dot(q.normal, fwd);
    if (facing > 1e-6) continue; // back face
    const shade = Math.min(1, ambient + diffuse * Math.max(0, -dot(q.normal, light)));
    const vs: V[] = q.p.map((p, i) => ({
      x: (dot(p, right) - cx) * scale + W / 2, y: W / 2 - (dot(p, up) - cy) * scale, z: dot(p, fwd),
      u: q.uv ? q.uv[i][0] : 0, v: q.uv ? q.uv[i][1] : 0,
    }));
    // Shrink sampled UVs slightly towards the face centre to avoid bleeding from neighbouring texels.
    if (q.uv) {
      const mu = (vs[0].u + vs[2].u) / 2, mv = (vs[0].v + vs[2].v) / 2;
      for (const v of vs) { v.u += Math.sign(mu - v.u) * 1e-3; v.v += Math.sign(mv - v.v) * 1e-3; }
    }
    tri(vs[0], vs[1], vs[2], q, shade);
    tri(vs[0], vs[2], vs[3], q, shade);
  }
  return downsample(out, ss);
}

function downsample(img: RgbaImage, ss: number): RgbaImage {
  if (ss === 1) return img;
  const W = img.width / ss;
  const out = newImage(W, W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const s = ((y * ss + j) * img.width + x * ss + i) * 4;
      const al = img.data[s + 3];
      r += img.data[s] * al; g += img.data[s + 1] * al; b += img.data[s + 2] * al; a += al;
    }
    const d = (y * W + x) * 4;
    if (a > 0) { out.data[d] = r / a; out.data[d + 1] = g / a; out.data[d + 2] = b / a; out.data[d + 3] = a / (ss * ss); }
  }
  return out;
}

/** Frame with the most visible texels: animated sheets often start with an empty or dim frame. */
export function bestFrame(t: IrTexture): number {
  if (t.frameCount <= 1) return 0;
  const img = textureImage(t);
  let best = 0, bestScore = -1;
  for (let f = 0; f < t.frameCount; f++) {
    const fx = (f % t.layout.columns) * t.frameWidth, fy = Math.floor(f / t.layout.columns) * t.frameHeight;
    let score = 0;
    for (let y = 0; y < t.frameHeight; y += 2) for (let x = 0; x < t.frameWidth; x += 2) score += img.data[((fy + y) * img.width + fx + x) * 4 + 3];
    if (score > bestScore * 1.02) { best = f; bestScore = score; }
  }
  return best;
}

export function renderIconImage(model: IrModel, textures: IrTexture[], opts: IconOptions = {}): RgbaImage {
  return renderQuads(collectQuads(model, textures, opts), opts);
}

export function renderIcon(model: IrModel, textures: IrTexture[], opts: IconOptions = {}): Uint8Array {
  return encodePng(renderIconImage(model, textures, opts));
}

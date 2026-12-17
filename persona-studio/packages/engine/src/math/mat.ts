import type { Vec3 } from '../ir/types.js';

/** Row-major 3x3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const RAD = Math.PI / 180;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mulS = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const mulV = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: Vec3): Vec3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function rotX(deg: number): Mat3 { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [1, 0, 0, 0, c, -s, 0, s, c]; }
export function rotY(deg: number): Mat3 { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
export function rotZ(deg: number): Mat3 { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
export function rotAxis(axis: 0 | 1 | 2, deg: number): Mat3 { return axis === 0 ? rotX(deg) : axis === 1 ? rotY(deg) : rotZ(deg); }

export function mul(a: Mat3, b: Mat3): Mat3 {
  const r = new Array(9) as Mat3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
export const apply = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
export const transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** Blockbench / three.js 'ZYX' Euler: R = Rz * Ry * Rx (X is applied first). */
export function eulerZYX(r: Vec3): Mat3 { return mul(rotZ(r[2]), mul(rotY(r[1]), rotX(r[0]))); }

/** Inverse of eulerZYX; returns degrees. */
export function toEulerZYX(m: Mat3): Vec3 {
  const sy = -m[6];
  if (Math.abs(sy) < 0.9999999) {
    return [Math.atan2(m[7], m[8]) / RAD, Math.asin(Math.max(-1, Math.min(1, sy))) / RAD, Math.atan2(m[3], m[0]) / RAD];
  }
  return [0, (sy > 0 ? 90 : -90), Math.atan2(-m[1], m[4]) / RAD];
}

/** Java 1.21.11+ element rotation: X, then Y, then Z are applied in that order → R = Rz * Ry * Rx as well. */
export const eulerXYZApplied = eulerZYX;

export function maxAbsDiff(a: Mat3, b: Mat3): number {
  let d = 0;
  for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  return d;
}

/** Rotates point p around pivot by matrix m. */
export const rotateAround = (m: Mat3, pivot: Vec3, p: Vec3): Vec3 => add(apply(m, sub(p, pivot)), pivot);

export const round = (v: number, digits = 4) => { const f = 10 ** digits; const r = Math.round(v * f) / f; return Object.is(r, -0) ? 0 : r; };
export const roundV = (v: Vec3, digits = 4): Vec3 => [round(v[0], digits), round(v[1], digits), round(v[2], digits)];

import { inspectUpload, convertCosmetic, type JavaModel, type Vec3 } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { displayRotationMatrix, elementRotationMatrix, inflatedBox } from '/home/z/my-project/persona-studio/packages/engine/src/convert/javaModel.js';
import { add, apply, sub } from '/home/z/my-project/persona-studio/packages/engine/src/math/mat.js';
import { readFileSync } from 'node:fs';
const ANCHOR = { centre: [0, 28, 0] as Vec3, pxPerUnit: 0.625 };
const corners = (f: Vec3, t: Vec3): Vec3[] => { const o: Vec3[] = []; for (let i = 0; i < 8; i++) o.push([i & 1 ? t[0] : f[0], i & 2 ? t[1] : f[1], i & 4 ? t[2] : f[2]]); return o; };
function wornCorners(model: JavaModel): Vec3[] {
  const d = model.display.head!;
  const R = displayRotationMatrix(d.rotation ?? [0, 0, 0]);
  const s = d.scale ?? [1, 1, 1], t = d.translation ?? [0, 0, 0];
  return model.elements.map((e) => corners(e.from, e.to).map((p) => {
    let q = p;
    if (e.rotation) q = add(apply(elementRotationMatrix(e.rotation), sub(p, e.rotation.origin)), e.rotation.origin);
    const v = add(apply(R, [(q[0] - 8) * s[0], (q[1] - 8) * s[1], (q[2] - 8) * s[2]]), t);
    return [ANCHOR.centre[0] + v[0] * ANCHOR.pxPerUnit, ANCHOR.centre[1] + v[1] * ANCHOR.pxPerUnit, ANCHOR.centre[2] + v[2] * ANCHOR.pxPerUnit] as Vec3;
  })).flat();
}
const all = [];
for (const b of ['/home/z/my-project/upload/cosmetics.zip', '/home/z/my-project/upload/cosmetics1.zip']) all.push(...(await inspectUpload(readFileSync(b), 'b')).cosmetics);
console.log('body ref: torso z 0..2 (front z<0), y 12..24 | head y 24..32');
for (const cos of all.filter((c) => c.classification.category === 'back')) {
  const conv = convertCosmetic(cos, { mcVersion: '1.21.11', namespace: 'persona' });
  const worn = wornCorners(conv.wearable!.model);
  const xs = worn.map((p) => p[0]), ys = worn.map((p) => p[1]), zs = worn.map((p) => p[2]);
  const off = cos.attachment.offset;
  const flags: string[] = [];
  if (Math.min(...zs) < 2.5) flags.push('z_min<2.5 intersects torso');
  if (Math.max(...ys) > 32.5) flags.push(`above head (+${(Math.max(...ys) - 32).toFixed(1)})`);
  if (Math.min(...ys) < 10) flags.push('below waist');
  if (conv.wearable!.stats.elements === 0) flags.push('NO ELEMENTS');
  const scale = conv.wearable!.model.display.head?.scale ?? [1, 1, 1];
  if (scale[0] < 0.99) flags.push(`shrunk scale=${scale[0].toFixed(2)}`);
  const t = conv.wearable!.model.display.head?.translation ?? [];
  console.log(`${cos.id.padEnd(44)} off=[${off.join(',')}] worn x[${Math.min(...xs).toFixed(0)},${Math.max(...xs).toFixed(0)}] y[${Math.min(...ys).toFixed(0)},${Math.max(...ys).toFixed(0)}] z[${Math.min(...zs).toFixed(1)},${Math.max(...zs).toFixed(1)}] ${flags.join(' | ') || 'ok'}`);
}

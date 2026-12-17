import { inspectUpload, type Vec3 } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { inflatedBox } from '/home/z/my-project/persona-studio/packages/engine/src/convert/javaModel.js';
import { readFileSync } from 'node:fs';
const all = [];
for (const b of ['/home/z/my-project/upload/cosmetics.zip', '/home/z/my-project/upload/cosmetics1.zip']) all.push(...(await inspectUpload(readFileSync(b), 'b')).cosmetics);
for (const id of ['ice_and_fire_15', 'white_talisman_9', 'mermaid_tail', 'darkness_magic_soul_ghost_sorcerer_wings', 'white_wings', 'rgb_wings', 'dark_pumpkin']) {
  const cos = all.find((c) => c.id === id)!;
  const model = cos.models.find((m) => m.identifier === cos.primaryModelId)!;
  const boxes = model.bones.flatMap((b) => b.cubes.map(inflatedBox));
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], b[0][i]); max[i] = Math.max(max[i], b[1][i]); }
  const bones = [...new Set(model.bones.filter((b) => b.cubes.length).map((b) => `${b.name}(p=${b.skeletonParent ?? '-'})`))];
  console.log(`${id.padEnd(44)} x[${min[0].toFixed(1)},${max[0].toFixed(1)}] y[${min[1].toFixed(1)},${max[1].toFixed(1)}] z[${min[2].toFixed(1)},${max[2].toFixed(1)}] bones=${bones.join(',')}`);
}

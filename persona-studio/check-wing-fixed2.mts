import { readFileSync, writeFileSync } from 'node:fs';
import { inspectUpload, convertCosmetic } from './packages/engine/src/index.js';
import { renderIcon } from './packages/engine/src/render/rasterizer.js';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
for (const id of ['cursed_rune_wings', 'heart_ribbon_wings', 'black_infernal_flame_reaper_skeleton_wings']) {
  const cos = r.cosmetics.find(c => c.id === id)!;
  const conv = convertCosmetic(cos, { mcVersion: '1.21.4', namespace: 'persona' });
  // render the WEARABLE (filled) model through its IR reconstruction: use the prepared model directly
  const prepared = cos.models.find(m => m.identifier === cos.primaryModelId)!;
  const { preparedModel } = await import('./packages/engine/src/convert/pipeline.js');
  const filled = preparedModel(cos, { mcVersion: '1.21.4', namespace: 'persona' })!;
  console.log(id, 'filledFaces:', filled.filledFaces);
  for (const f of [0, 8]) {
    writeFileSync(`/tmp/fix2_${id}_back_f${f}.png`, renderIcon(filled, cos.textures, { yaw: 180, pitch: 10, frame: f, size: 200 }));
    writeFileSync(`/tmp/fix2_${id}_front_f${f}.png`, renderIcon(filled, cos.textures, { yaw: 0, pitch: 10, frame: f, size: 200 }));
  }
}
console.log('done');

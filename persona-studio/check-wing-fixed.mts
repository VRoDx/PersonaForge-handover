import { readFileSync, writeFileSync } from 'node:fs';
import { inspectUpload } from './packages/engine/src/index.js';
import { renderIcon } from './packages/engine/src/render/rasterizer.js';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
for (const id of ['cursed_rune_wings', 'heart_ribbon_wings', 'black_infernal_flame_reaper_skeleton_wings']) {
  const wing = r.cosmetics.find(c => c.id === id)!;
  for (const f of [0, 8]) {
    writeFileSync(`/tmp/fix_${id}_back_f${f}.png`, renderIcon(wing.models[0], wing.textures, { yaw: 180, pitch: 10, frame: f, size: 200 }));
    writeFileSync(`/tmp/fix_${id}_front_f${f}.png`, renderIcon(wing.models[0], wing.textures, { yaw: 0, pitch: 10, frame: f, size: 200 }));
  }
}
console.log('done');

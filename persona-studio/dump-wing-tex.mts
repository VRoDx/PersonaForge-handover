import { readFileSync, writeFileSync } from 'node:fs';
import { inspectUpload } from './packages/engine/src/index.js';
import { textureImage } from './packages/engine/src/render/rasterizer.js';
import { encodePng } from './packages/engine/src/source/png.js';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
const wing = r.cosmetics.find(c => c.id === 'cursed_rune_wings')!;
const img = textureImage(wing.textures[0]);
// frame 0 + frame 8 upscaled
for (const f of [0, 8]) {
  const out = { width: 128, height: 128, data: new Uint8Array(128*128*4) };
  for (let y = 0; y < 128; y++) out.data.set(img.data.subarray(((f*128+y)*128)*4, ((f*128+y)*128+128)*4), y*128*4);
  writeFileSync(`/tmp/wingframe${f}.png`, encodePng(out));
}
console.log('written');

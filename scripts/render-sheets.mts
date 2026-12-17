import { inspectUpload } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { readFileSync } from 'node:fs';
import { convertCosmeticParts } from '/home/z/my-project/persona-studio/packages/engine/src/convert/pipeline.js';
import { decodePng, encodePng, newImage } from '/home/z/my-project/persona-studio/packages/engine/src/source/png.js';
import { writeFileSync } from 'node:fs';
// Scale a 64x32 sheet 8x nearest-neighbour for visual inspection.
function upscale(data: Uint8Array, w: number, h: number, k: number) {
  const img = decodePng(data);
  const out = newImage(w * k, h * k);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const d = ((y * k + j) * w * k + x * k + i) * 4;
      out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2];
      out.data[d + 3] = img.data[s + 3] > 0 ? 255 : 0;
    }
  }
  return encodePng(out);
}
const bundles = ['/home/z/my-project/upload/cosmetics.zip', '/home/z/my-project/upload/cosmetics1.zip'];
const all = [];
for (const b of bundles) all.push(...(await inspectUpload(readFileSync(b), 'b')).cosmetics);
const wanted = ['black_tie_suit_top', 'rgb_tattoo', 'cosmic_galaxy_void_neon_trousers', 'cosmic_pants', 'dark_boots', 'flaming_skull_shirt', 'peach_suit', 'robot_gloves'];
for (const id of wanted) {
  const cos = all.find((c) => c.id === id);
  if (!cos) { console.log('missing', id); continue; }
  const parts = convertCosmeticParts(cos, { mcVersion: '1.21.4', namespace: 'persona' });
  for (const p of parts) {
    if (!p.equipment) continue;
    if (p.equipment.piece.humanoid) writeFileSync(`/tmp/sheets/${p.itemId}_layer1.png`, upscale(p.equipment.piece.humanoid, 64, 32, 8));
    if (p.equipment.piece.humanoidLeggings) writeFileSync(`/tmp/sheets/${p.itemId}_layer2.png`, upscale(p.equipment.piece.humanoidLeggings, 64, 32, 8));
    console.log(p.itemId, 'slot', p.equipment.piece.slot);
  }
}

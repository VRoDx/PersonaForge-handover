/** Texture opacity analysis: source textures vs baked armor layers. */
import { readFileSync } from 'node:fs';
import { decodePng } from '../persona-studio/packages/engine/src/source/png.js';

const F = '/home/z/my-project/scripts/diag-out/';
for (const f of [
  'vintage_black_jeans_src_body.png', 'vintage_black_jeans_layer2.png',
  'cosmic_galaxy_void_neon_trousers_src_cosmic_galaxy_void_neon_trousers_body.png',
  'rgb_tattoo_src_body.png', 'rgb_tattoo_layer1.png',
  'flaming_skull_shirt_src_flaming_skull_shirt.png', 'flaming_skull_shirt_layer1.png',
  'robot_gloves_src_texture.png', 'robot_gloves_layer1.png',
  'black_tie_suit_top_src_body.png', 'black_tie_suit_top_layer1.png',
  'ducky_pajamas_src_body.png', 'ducky_pajamas_layer2.png',
  'dark_shadow_legs_src_texture.png', 'dark_shadow_legs_layer2.png',
]) {
  const img = decodePng(new Uint8Array(readFileSync(F + f)));
  let opaque = 0;
  const total = img.width * img.height;
  for (let i = 0; i < total; i++) if (img.data[i * 4 + 3] > 0) opaque++;
  console.log(`${f}: ${img.width}x${img.height} opaque=${((opaque / total) * 100).toFixed(1)}%`);
}

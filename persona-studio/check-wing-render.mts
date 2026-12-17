import { readFileSync } from 'node:fs';
import { inspectUpload } from './packages/engine/src/index.js';
import { renderIcon, textureImage, bestFrame } from './packages/engine/src/render/rasterizer.js';
import { encodePng } from './packages/engine/src/source/png.js';
import { buildJavaModel, PLAYER_NECK_Y } from './packages/engine/src/convert/javaModel.js';
import { convertCosmetic } from './packages/engine/src/convert/pipeline.js';
import { writeFileSync } from 'node:fs';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
const wing = r.cosmetics.find(c => c.id === 'cursed_rune_wings')!;
const tex = wing.textures.find(t => t.id === wing.primaryModelId ? true : false) ?? wing.textures[0];
console.log('wing textures:', wing.textures.map(t=>({id:t.id, frames:t.frameCount, fw:t.frameWidth, fh:t.frameHeight, role:t.role})));

const conv = convertCosmetic(wing, { mcVersion: '1.21.4', namespace: 'persona' });
console.log('wearMode:', conv.wearMode, 'elements:', conv.wearable?.stats.elements);

// Render the Java model from front (yaw=180 means looking at the player's front) and back
const srcTex = wing.textures[0];
const img = textureImage(srcTex);
console.log('texture img:', img.width, img.height);

// simulate what each frame shows: render the SOURCE model (IR) with frame f
for (const f of [0, 4, 8, 12]) {
  const png = renderIcon(wing.models[0], wing.textures, { yaw: 180, pitch: 10, frame: f, size: 220 });
  writeFileSync(`/tmp/wing_back_f${f}.png`, png);
  const pngF = renderIcon(wing.models[0], wing.textures, { yaw: 0, pitch: 10, frame: f, size: 220 });
  writeFileSync(`/tmp/wing_front_f${f}.png`, pngF);
}
console.log('rendered frames');

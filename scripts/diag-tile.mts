// Step-by-step tile paint debug for dark_boots (inline copy of the engine logic)
import { PERSONA_TILE_BOXES, boxRect, ARMOR_BOXES } from '/home/z/my-project/persona-studio/packages/engine/src/convert/equipment.js';
import { decodePng, newImage } from '/home/z/my-project/persona-studio/packages/engine/src/source/png.js';
import fs from 'node:fs';

const inner = fs.readFileSync('/tmp/src-unpack/Dark Boots (persona).zip');
const c = await inspectZip();
async function inspectZip() {
  const mod = await import('/home/z/my-project/persona-studio/packages/engine/src/source/inspect.js');
  return mod.inspectPersonaZip(new Uint8Array(inner), 'Dark Boots (persona).zip');
}
const bodyTex = c.textures.find((t: any) => t.role === 'body_layer')!;
const sheet = decodePng(bodyTex.png);
console.log('body.png', sheet.width, 'x', sheet.height, 'frameCount', bodyTex.frameCount, 'frame', bodyTex.frameWidth, bodyTex.frameHeight);

const img = newImage(64, 32);
const cnt = (im: any) => { let o = 0; for (let i = 3; i < im.data.length; i += 4) if (im.data[i] > 10) o++; return o; };

const tile = { width: 64, height: 64, data: sheet.data.subarray(0, 64 * 64 * 4) };
const legRegion = { x0: 16, y0: 32, x1: 32, y1: 48 };
let op = 0;
for (let y = legRegion.y0; y < legRegion.y1; y++) for (let x = legRegion.x0; x < legRegion.x1; x++) if (tile.data[(y * 64 + x) * 4 + 3] > 10) op++;
console.log('tile legRight region opaque:', op);

const box = PERSONA_TILE_BOXES.find((b) => b.limb === 'legRight' && !b.overlay)!;
const north = boxRect(box, 'north');
console.log('legRight tile box:', JSON.stringify(box), 'north rect:', north);
let nop = 0;
for (let y = Math.min(north[1], north[3]); y < Math.max(north[1], north[3]); y++) for (let x = Math.min(north[0], north[2]); x < Math.max(north[0], north[2]); x++) if (tile.data[(y * 64 + x) * 4 + 3] > 10) nop++;
console.log('legRight north patch opaque:', nop, '/', (north[2] - north[0]) * (north[3] - north[1]));

// paint into armor sheet leg box (inline paintTileBox)
const armourBox = ARMOR_BOXES.leg;
const FACE_NAMES = ['east', 'north', 'west', 'south', 'up', 'down'] as const;
for (const f of FACE_NAMES) {
  const src = boxRect(box, f);
  const dst = boxRect(armourBox, f as any);
  const w = Math.max(1, Math.round(Math.abs(src[2] - src[0]))), h = Math.max(1, Math.round(Math.abs(src[3] - src[1])));
  let painted = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sx = Math.min(63, Math.max(0, Math.round(src[0] + (i * (src[2] - src[0])) / w)));
    const sy = Math.min(63, Math.max(0, Math.round(src[1] + (j * (src[3] - src[1])) / h)));
    const s = (sy * 64 + sx) * 4;
    if (tile.data[s + 3] === 0) continue;
    const x = Math.round(Math.min(dst[0], dst[2])) + i, y = Math.round(Math.min(dst[1], dst[3])) + j;
    const d = (y * 64 + x) * 4;
    img.data[d] = tile.data[s]; img.data[d + 1] = tile.data[s + 1]; img.data[d + 2] = tile.data[s + 2]; img.data[d + 3] = tile.data[s + 3];
    painted++;
  }
  console.log('face', f, 'painted px:', painted, 'src rect', src, 'dst rect', dst);
}
console.log('after tile paint opaque:', cnt(img));
fs.writeFileSync('/tmp/diag-tile-sheet.png', Buffer.from(encodeImg(img)));
function encodeImg(im: any) {
  const mod = fs.readFileSync('/dev/null'); // placeholder
  return new Uint8Array(0);
}

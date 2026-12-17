import { readFileSync, writeFileSync } from 'node:fs';
import { inspectUpload } from './packages/engine/src/index.js';
import { textureImage } from './packages/engine/src/render/rasterizer.js';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
const wing = r.cosmetics.find(c => c.id === 'cursed_rune_wings')!;
const tex = wing.textures[0];
const img = textureImage(tex);

// alpha coverage of each uv region (frame 0)
function cov(uv: number[]) {
  const [u1,v1,u2,v2] = uv;
  const x0=Math.min(u1,u2), x1=Math.max(u1,u2), y0=Math.min(v1,v2), y1=Math.max(v1,v2);
  let cnt=0, tot=0;
  for (let y=Math.floor(y0); y<Math.ceil(y1); y++) for (let x=Math.floor(x0); x<Math.ceil(x1); x++) { tot++; if (img.data[(y*img.width+x)*4+3] > 0) cnt++; }
  return `${cnt}/${tot} (${Math.round(100*cnt/tot)}%)`;
}
const m = wing.models[0];
for (const b of m.bones) for (const c of b.cubes) {
  const f = c.faces as any;
  const parts = Object.entries(f).map(([k,v]: any) => `${k}=[${v.uv}] ${cov(v.uv)}`);
  console.log(`cube rot=(${c.rotation.join(',')}) :: ${parts.join('  |  ')}`);
}

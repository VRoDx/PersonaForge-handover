import { readFileSync } from 'node:fs';
import { inspectUpload } from './packages/engine/src/index.js';
import { textureImage } from './packages/engine/src/render/rasterizer.js';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
const wing = r.cosmetics.find(c => c.id === 'cursed_rune_wings')!;
const tex = wing.textures[0];
const img = textureImage(tex);
// check region emptiness per frame for the inner-face regions
const regions = [[12,44,28,71],[28,44,12,71],[62,45,74,72],[99,44,107,71],[107,44,99,71]];
for (const [u1,v1,u2,v2] of regions) {
  const x0=Math.min(u1,u2), x1=Math.max(u1,u2), y0=Math.min(v1,v2), y1=Math.max(v1,v2);
  const per: number[] = [];
  for (let f=0; f<tex.frameCount; f++) {
    const fy=f*tex.frameHeight;
    let cnt=0;
    for (let y=Math.floor(y0);y<Math.ceil(y1);y++) for (let x=Math.floor(x0);x<Math.ceil(x1);x++) if (img.data[((fy+y)*img.width+x)*4+3]>0) cnt++;
    per.push(cnt);
  }
  console.log(`region [${u1},${v1},${u2},${v2}]: frames with art: ${per.map((c,i)=>c>0?i:null).filter(v=>v!==null).join(',') || 'NONE'}`);
}

import { readFileSync } from 'node:fs';
import { inspectUpload } from './packages/engine/src/index.js';
import { textureImage } from './packages/engine/src/render/rasterizer.js';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
const cos = r.cosmetics.find(c => c.id === 'black_infernal_flame_reaper_skeleton_wings')!;
console.log('textures:', cos.textures.map(t => ({id: t.id, fw: t.frameWidth, fh: t.frameHeight, frames: t.frameCount, role: t.role})));
const m = cos.models.find(x => x.identifier === cos.primaryModelId)!;
const texById = new Map(cos.textures.map(t => [t.id, t]));
let pairs = 0;
for (const b of m.bones) for (const c of b.cubes) {
  const faceList = Object.entries(c.faces);
  if (faceList.length < 2) continue;
  pairs++;
  if (pairs > 6) continue;
  const desc = faceList.map(([f, face]: any) => {
    const t = texById.get(face.texture);
    const img = textureImage(t!);
    // coverage of this uv region in frame 0
    const [u1,v1,u2,v2] = face.uv;
    const x0=Math.min(u1,u2),x1=Math.max(u1,u2),y0=Math.min(v1,v2),y1=Math.max(v1,v2);
    let cnt=0;
    for (let y=Math.floor(y0);y<Math.ceil(y1);y++) for (let x=Math.floor(x0);x<Math.ceil(x1);x++) if (img.data[(y*img.width+x)*4+3]>0) cnt++;
    return `${f}@${face.texture}[${face.uv}] ${cnt}`;
  });
  console.log(`cube rot=(${c.rotation}) :: ${desc.join(' | ')}`);
}
console.log('cubes with 2+ faces:', pairs);

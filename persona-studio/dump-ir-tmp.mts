import { readFileSync, writeFileSync } from 'node:fs';
import { inspectUpload } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';

const ids = process.argv[2] ? process.argv[2].split(',') : ['cosmic_pants'];
const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
for (const c of r.cosmetics) {
  if (!ids.includes(c.id)) continue;
  const out: any = { id: c.id, classification: c.classification, attachment: c.attachment, models: [], textures: c.textures.map(t => ({ id: t.id, role: t.role, w: t.width, h: t.height, fw: t.frameWidth, fh: t.frameHeight, frames: t.frameCount, layout: t.layout.kind, sourceFile: t.sourceFile })) };
  for (const m of c.models) {
    out.models.push({
      identifier: m.identifier, provenance: m.provenance, primary: m.identifier === c.primaryModelId, slim: m.identifier === c.slimModelId,
      bones: m.bones.filter(b => b.cubes.length).map(b => ({
        name: b.name, provenance: b.provenance, skeletonParent: b.skeletonParent, parent: b.parent,
        cubes: b.cubes.map(cb => ({ from: cb.from, to: cb.to, inflate: cb.inflate, rot: cb.rotation, prov: cb.provenance, faces: Object.keys(cb.faces) })),
      })),
    });
  }
  console.log(JSON.stringify(out, null, 1));
}

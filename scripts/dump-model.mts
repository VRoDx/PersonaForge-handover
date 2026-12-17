/** Dump model cubes + faces of specific pieces to understand bake failures. */
import { readFileSync } from 'node:fs';
import { inspectPersonaZip } from '../persona-studio/packages/engine/src/index.js';

const SRC = '/home/z/my-project/persona-studio/apps/server/data/projects/428be8d0/sources';
for (const f of process.argv.slice(2)) {
  const c = await inspectPersonaZip(new Uint8Array(readFileSync(`${SRC}/${f}.zip`)), `${f}.zip`);
  const m = c.models.find((x) => x.identifier === c.primaryModelId) ?? c.models[0];
  console.log(`\n=== ${c.id} [${c.metadata.pieceType}] models=${c.models.length} primary=${c.primaryModelId} provenance=${m?.provenance}`);
  console.log('textures:', c.textures.map((t) => `${t.id}(${t.role}) ${t.width}x${t.height} frames=${t.frameCount} layout=${t.layout.kind}/${t.layout.columns}x${t.layout.rows}/${t.layout.source}`));
  if (!m) continue;
  for (const b of m.bones) {
    if (!b.cubes.length) continue;
    console.log(` bone ${b.name} (sp=${b.skeletonParent ?? '-'}) prov=${b.provenance ?? 'orig'}`);
    for (const cb of b.cubes) {
      const faces = Object.entries(cb.faces).map(([f2, v]) => `${f2}=[${v!.uv}]`).join(' ');
      console.log(`   cube ${cb.from}->${cb.to} inf=${cb.inflate} mir=${cb.mirror} ${faces.slice(0, 150)}`);
    }
  }
}

import { inspectUpload, convertForTest } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
const dir = '/tmp/trousertest';
import { readdirSync, readFileSync } from 'node:fs';
import { convertCosmetic } from '/home/z/my-project/persona-studio/packages/engine/src/convert/pipeline.js';
for (const f of readdirSync(dir)) {
  if (!f.endsWith('.zip')) continue;
  const r = await inspectUpload(readFileSync(`${dir}/${f}`), f, []);
  for (const cos of r.cosmetics) {
    console.log('=== ' + f);
    console.log('pieceType:', cos.metadata.pieceType, '| category:', cos.classification.category);
    console.log('classification:', JSON.stringify(cos.classification));
    const conv = convertCosmetic(cos, { mcVersion: '1.21.4', namespace: 'persona' });
    console.log('wearMode:', conv.wearMode, '| equipment slot:', (conv.equipment as any)?.piece.slot ?? 'none');
    console.log('diagnostics:', conv.diagnostics.map((d: any) => `${d.level}:${d.code}: ${d.message.slice(0, 130)}`));
  }
}

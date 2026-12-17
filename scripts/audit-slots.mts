import { inspectUpload } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { convertCosmetic } from '/home/z/my-project/persona-studio/packages/engine/src/convert/pipeline.js';
import { readFileSync } from 'node:fs';
for (const bundle of ['/home/z/my-project/upload/cosmetics.zip', '/home/z/my-project/upload/cosmetics1.zip']) {
  const r = await inspectUpload(readFileSync(bundle), bundle, []);
  console.log('##### ' + bundle.split('/').pop() + ' -> ' + r.cosmetics.length + ' pieces');
  for (const cos of r.cosmetics.sort((a, b) => a.id.localeCompare(b.id))) {
    const cl = cos.classification;
    const reasons = cl.reasons.join(' | ').slice(0, 150);
    const conv = convertCosmetic(cos, { mcVersion: '1.21.4', namespace: 'persona' });
    const slot = (conv as any).equipment?.piece.slot ?? (conv.wearMode === 'head_slot' ? 'HEAD' : conv.wearMode);
    console.log(`${cos.id.padEnd(42)} ${String(cos.metadata.pieceType).padEnd(24)} ${String(cl.category).padEnd(10)} conf=${cl.confidence} slot=${String(slot).padEnd(6)} shares=${(reasons.match(/surface share by body part: (.*)$/)?.[1] ?? '-')}`);
  }
}

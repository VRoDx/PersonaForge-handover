import { readFileSync } from 'node:fs';
import { inspectUpload, convertCosmetic, preparedModel } from './packages/engine/src/index.js';

const r = await inspectUpload(new Uint8Array(readFileSync('/home/z/my-project/upload/cosmetics.zip')), 'cosmetics.zip');
for (const id of ['cosmic_pants', 'dark_boots', 'soulfire_armour', 'deep_dark_sculk_warden_king_suit', 'sundering_ender', 'orange_glow_top']) {
  const cos = r.cosmetics.find(c => c.id === id);
  if (!cos) { console.log(id, 'NOT FOUND'); continue; }
  const filled = preparedModel(cos, { mcVersion: '1.21.4', namespace: 'persona' })!;
  const conv = convertCosmetic(cos, { mcVersion: '1.21.4', namespace: 'persona' });
  const parts = (await import('./packages/engine/src/convert/pipeline.js')).convertCosmeticParts(cos, { mcVersion: '1.21.4', namespace: 'persona' });
  const xs: number[] = [], ys: number[] = [];
  for (const b of filled.bones) for (const c of b.cubes) { xs.push(c.from[0], c.to[0]); ys.push(c.from[1], c.to[1]); }
  console.log(`${id}: bones=${[...new Set(filled.bones.filter(b=>b.cubes.length).map(b=>b.name))].join(',')} | y ${Math.min(...ys)}..${Math.max(...ys)} x ${Math.min(...xs)}..${Math.max(...xs)} | filled=${filled.filledFaces ?? 0} | wear=${conv.wearMode} | parts=[${parts.map(p=>p.itemId+':'+p.wearMode).join(', ')}]`);
}

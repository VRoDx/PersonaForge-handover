// Prints a one-line summary per cosmetic of a persona bundle: npx tsx scripts/smoke.ts <bundle.zip>
import { readFile } from 'node:fs/promises';
import { inspectUpload } from '../packages/engine/src/source/inspect.js';

const file = process.argv[2];
if (!file) { console.error('usage: tsx scripts/smoke.ts <bundle.zip>'); process.exit(2); }
const r = await inspectUpload(new Uint8Array(await readFile(file)), file);
for (const c of r.cosmetics) {
  const d = c.diagnostics;
  console.log([c.id, c.classification.category, c.content, c.models.length, c.animations.length,
    c.textures.map((t) => `${t.id}:${t.frameWidth}x${t.frameHeight}x${t.frameCount}`).join(','),
    d.filter((x) => x.level === 'error').map((x) => x.code).join(','), d.filter((x) => x.level === 'warning').map((x) => x.code).join(',')].join('\t'));
}
console.log(`${r.cosmetics.length} cosmetics, ${r.errors.length} errors`, r.errors);

// Converts every cosmetic of a bundle for a Minecraft version and prints conversion stats.
// npx tsx scripts/convert-stats.ts <bundle.zip> [mcVersion]
import { readFile } from 'node:fs/promises';
import { inspectUpload } from '../packages/engine/src/source/inspect.js';
import { convertCosmetic } from '../packages/engine/src/convert/pipeline.js';

const file = process.argv[2];
const mc = process.argv[3] ?? '1.21.4';
const r = await inspectUpload(new Uint8Array(await readFile(file)), file);
const tot = { exact: 0, approx: 0, elements: 0, maxErr: 0 };
const modes: Record<string, number> = {};
for (const c of r.cosmetics) {
  const conv = convertCosmetic(c, { mcVersion: mc, namespace: 'persona' });
  modes[conv.wearMode] = (modes[conv.wearMode] ?? 0) + 1;
  const m = conv.wearable ?? conv.display;
  const st = m?.stats;
  if (st) { tot.exact += st.exactRotations; tot.approx += st.approximatedRotations; tot.elements += st.elements; tot.maxErr = Math.max(tot.maxErr, st.maxRotationErrorPx); }
  const head = m?.model.display.head;
  console.log([c.id, c.classification.category, conv.wearMode, conv.unwornParts.join('+'), st ? `${st.elements}el ${st.exactRotations}ex ${st.approximatedRotations}ap ${st.maxRotationErrorPx}px` : '',
    head ? `t=${head.translation} s=${head.scale?.[0]}` : '', conv.emote ? `frames=${conv.emote.frameCount}` : '',
    conv.diagnostics.filter((d) => d.level !== 'info').map((d) => d.code).join(',')].join('\t'));
}
console.log(mc, modes, tot);

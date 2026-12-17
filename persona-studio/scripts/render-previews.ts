// Renders a contact sheet of every cosmetic of a bundle: npx tsx scripts/render-previews.ts <bundle.zip> <out.png> [icon|player|back] [cell]
import { readFile, writeFile } from 'node:fs/promises';
import { inspectUpload } from '../packages/engine/src/source/inspect.js';
import { iconFor } from '../packages/engine/src/render/icon.js';
import { renderOnPlayer } from '../packages/engine/src/render/mannequin.js';
import { blit, decodePng, encodePng, newImage } from '../packages/engine/src/source/png.js';

const [file, outPath, mode = 'icon', cellArg] = process.argv.slice(2);
if (!file || !outPath) { console.error('usage: tsx scripts/render-previews.ts <bundle.zip> <out.png> [icon|player|back] [cell]'); process.exit(2); }
const only = process.env.ONLY?.split(',');
const r = await inspectUpload(new Uint8Array(await readFile(file)), file);
const list = r.cosmetics.filter((c) => !only || only.includes(c.id));
const cell = Number(cellArg ?? 128);
const cols = Math.min(list.length, Number(process.env.COLS ?? 9));
const rows = Math.ceil(list.length / cols);
const sheet = newImage(cols * cell, rows * cell);
for (let i = 0; i < sheet.data.length; i += 4) { sheet.data[i] = 38; sheet.data[i + 1] = 40; sheet.data[i + 2] = 46; sheet.data[i + 3] = 255; }
list.forEach((c, i) => {
  const png = mode === 'icon' ? iconFor(c, { size: cell }) : renderOnPlayer(c, { size: cell, yaw: mode === 'back' ? 150 : mode === 'side' ? 90 : 25, pitch: 12 });
  const img = decodePng(png);
  // composite over the background
  const x0 = (i % cols) * cell, y0 = Math.floor(i / cols) * cell;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const s = (y * img.width + x) * 4, d = ((y0 + y) * sheet.width + x0 + x) * 4, a = img.data[s + 3] / 255;
    for (let k = 0; k < 3; k++) sheet.data[d + k] = img.data[s + k] * a + sheet.data[d + k] * (1 - a);
  }
});
void blit;
await writeFile(outPath, encodePng(sheet));
console.log(`${list.length} cosmetics -> ${outPath}`);

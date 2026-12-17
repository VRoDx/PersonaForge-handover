// Diagnose dark_boots equipment bake: which path paints what.
import { inspectPersonaZip } from '/home/z/my-project/persona-studio/packages/engine/src/source/inspect.js';
import { bakeEquipment } from '/home/z/my-project/persona-studio/packages/engine/src/convert/equipment.js';
import { preparedModel } from '/home/z/my-project/persona-studio/packages/engine/src/convert/pipeline.js';
import { decodePng } from '/home/z/my-project/persona-studio/packages/engine/src/source/png.js';
import { encodePng } from '/home/z/my-project/persona-studio/packages/engine/src/source/png.js';
import fs from 'node:fs';

const zipPath = '/tmp/src-unpack/db/../..';
// Use the actual source zip from upload
const zip = fs.readFileSync('/home/z/my-project/upload/cosmetics.zip');
// Extract just the dark boots zip via engine: inspect expects a zip buffer of one persona
// Instead use the extracted folder path via the same inspect API on the inner zip:
// Simplest: read the inner zip file and pass it.
const inner = fs.readFileSync('/tmp/src-unpack/Dark Boots (persona).zip');

const c = await inspectPersonaZip(new Uint8Array(inner), 'Dark Boots (persona).zip');
const model = preparedModel(c, {});
console.log('id:', c.id, 'pieceType:', c.metadata.pieceType, 'category:', c.classification.category);
for (const t of c.textures) console.log('texture:', t.id, 'role:', t.role, t.sourceFile, 'frameCount:', t.frameCount, 'frame:', t.frameWidth + 'x' + t.frameHeight);
const eq = bakeEquipment(c, model);
if (!eq) { console.log('NO EQUIPMENT'); process.exit(0); }
console.log('slot:', eq.slot, 'fromTexture:', eq.fromTexture, 'fromGeometry:', eq.fromGeometry);
console.log('warnings:', eq.warnings);
if (eq.humanoid) {
  fs.writeFileSync('/tmp/diag-boots-layer.png', Buffer.from(eq.humanoid));
  const img = decodePng(eq.humanoid);
  let op = 0; for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 10) op++;
  console.log('humanoid layer opaque px:', op);
}

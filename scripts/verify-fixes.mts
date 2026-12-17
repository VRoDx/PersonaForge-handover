import { inspectUpload } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { convertCosmeticParts } from '/home/z/my-project/persona-studio/packages/engine/src/convert/pipeline.js';
import { readFileSync } from 'node:fs';
const { cosmetics } = await inspectUpload(readFileSync('/home/z/my-project/upload/cosmetics.zip'), 'b.zip');
const { cosmetics: c2 } = await inspectUpload(readFileSync('/home/z/my-project/upload/cosmetics1.zip'), 'b2.zip');
const all = [...cosmetics, ...c2];
const cases = ['cosmic_galaxy_void_neon_trousers', 'deep_dark_sculk_warden_king_suit', 'peach_suit', 'ice_crystal_armor', 'rgb_tattoo', 'black_tie_suit_top', 'cursed_warning_red_x_entity_suit', 'wow_frog_hoodie', 'ender_dragon_costume', 'void_enderman'];
for (const id of cases) {
  const cos = all.find((c) => c.id === id)!;
  const parts = convertCosmeticParts(cos, { mcVersion: '1.21.4', namespace: 'persona' });
  console.log(`== ${id} (pieceType=${cos.metadata.pieceType}, cat=${cos.classification.category})`);
  for (const p of parts) {
    console.log(`   -> ${p.itemId}  wearMode=${p.wearMode}  slot=${(p.equipment as any)?.piece.slot ?? '-'}  name="${p.cosmetic.metadata.displayName}"`);
    for (const d of p.diagnostics) if (d.level !== 'info' || d.code === 'wear.split_summary') console.log(`      [${d.level}] ${d.message.slice(0, 150)}`);
  }
}

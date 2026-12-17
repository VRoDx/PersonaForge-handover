import { inspectUpload } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { readFileSync } from 'node:fs';
for (const bundle of ['/home/z/my-project/upload/cosmetics.zip', '/home/z/my-project/upload/cosmetics1.zip']) {
  const r = await inspectUpload(readFileSync(bundle), bundle, []);
  for (const cos of r.cosmetics) {
    const anims = cos.animations;
    if (!anims.length && !cos.textures.some((t) => t.frameCount > 1)) continue;
    const texAnim = cos.textures.filter((t) => t.frameCount > 1).map((t) => `${t.id}(${t.frameCount}f ${t.layout.kind} ${t.frameWidth}x${t.frameHeight} srcFT=${t.sourceFrameTime ?? '-'})`);
    const boneAnim = anims.map((a: any) => `${a.name}[${a.length}s loop=${a.loop} bones=${Object.keys(a.tracks ?? {}).length}]`);
    console.log(`${cos.id.padEnd(40)} cat=${cos.classification.category.padEnd(9)} bone:[${boneAnim.join(' | ')}] tex:[${texAnim.join(' | ')}]`);
  }
}

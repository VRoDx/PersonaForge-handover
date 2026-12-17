/**
 * Wing fix verification: conversion placement, mcmeta animation files in every
 * plugin package, and player-view renders from all four angles.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { inspectUpload, convertCosmetic, buildPackage, renderOnPlayer, PLUGINS } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { syntheticWing } from '/home/z/my-project/persona-studio/packages/engine/test/helpers.js';

const OUT = '/home/z/my-project/scripts/wing-out';
mkdirSync(OUT, { recursive: true });
let fail = 0;
const ok = (cond: boolean, label: string, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? ' — ' + extra : ''}`); if (!cond) fail++; };

const [wing] = (await inspectUpload(await syntheticWing(), 'Wings (persona).zip')).cosmetics;
console.log('category:', wing.classification.category, '| auto offset:', wing.attachment.offset.join(', '));

// 1. conversion carries the animated texture + mcmeta
for (const mc of ['1.21.4', '1.21.11', '26.3']) {
  const conv = convertCosmetic(wing, { mcVersion: mc, namespace: 'persona' });
  const anim = conv.textures.filter((t) => t.mcmeta);
  ok(anim.length === 1 && anim[0].mcmeta.animation.frametime === 2, `conversion (${mc}) ships animated texture mcmeta`, `frametime=${anim[0]?.mcmeta?.animation?.frametime}`);
  ok(!!conv.wearable, `conversion (${mc}) has wearable back model`, `wearMode=${conv.wearMode}`);
}

// 2. every plugin package contains the .png + .png.mcmeta pair
for (const id of Object.keys(PLUGINS)) {
  const pkg = await buildPackage([wing], { plugin: id as keyof typeof PLUGINS, pluginVersion: PLUGINS[id as keyof typeof PLUGINS].versions[0], mcVersion: '1.21.11', namespace: 'persona', hmccCompanion: true, flatIcon: true });
  writeFileSync(`${OUT}/${id}.zip`, pkg.zip);
  execSync(`unzip -o -q "${OUT}/${id}.zip" -d "${OUT}/${id}"`);
  const files = execSync(`rg --files "${OUT}/${id}"`).toString().trim().split('\n');
  const mcmeta = files.filter((f) => f.endsWith('.png.mcmeta'));
  const png = files.filter((f) => f.endsWith('.png'));
  ok(mcmeta.length >= 1, `${id}: package ships .png.mcmeta`, mcmeta.join(', '));
  ok(png.length >= 2, `${id}: package ships textures`, `${png.length} png files`);
  const mcContent = mcmeta.length ? JSON.parse(execSync(`cat "${mcmeta[0]}"`).toString()) : null;
  ok(mcContent?.animation?.frametime === 2, `${id}: mcmeta frametime=2 like the reference`, JSON.stringify(mcContent?.animation ?? {}));
  const modelJson = files.find((f) => f.endsWith('.json') && !f.includes('icon'));
  if (modelJson && id === 'itemsadder') {
    const m = JSON.parse(execSync(`cat "${modelJson}"`).toString());
    ok(m.elements?.length > 0 && m.display?.head, 'ItemsAdder wearable model has elements + head display', `elements=${m.elements?.length}`);
  }
}

// 3. renders from all four views (yaw: 0=front?, 90, 180, 270) with the default lift applied
for (const [name, yaw] of [['front', 180], ['right', 90], ['back', 0], ['left', 270]] as const) {
  const png = renderOnPlayer(wing, { size: 220, yaw, pitch: 8 });
  writeFileSync(`${OUT}/view_${name}.png`, png);
  ok(png.length > 1000, `render ${name} view (yaw ${yaw})`, `${png.length} bytes`);
}

console.log(fail === 0 ? '\nALL WING CHECKS PASSED' : `\n${fail} WING CHECKS FAILED`);
process.exit(fail ? 1 : 0);

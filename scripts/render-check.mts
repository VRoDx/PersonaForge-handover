// Render the wing cosmetic on the mannequin from back/front/side + sneak pose, to reproduce in-game views.
import { inspectPersonaZip, renderOnPlayer, renderQuads, type IconOptions } from '/home/z/my-project/persona-studio/packages/engine/src/index.js';
import { mannequinQuads } from '/home/z/my-project/persona-studio/packages/engine/src/render/mannequin.js';
import { poseAt, PERSONA_RIG, REST_POSE, type WorldPose } from '/home/z/my-project/persona-studio/packages/engine/src/animation/rig.js';
import { writeFileSync } from 'node:fs';

const zipPath = process.argv[2] ?? '/home/z/my-project/persona-studio/apps/server/data/projects/e05ee615/sources/wing.zip';
const outPrefix = process.argv[3] ?? '/tmp/render-view';

const cos = await inspectPersonaZip(new Uint8Array(await (await import('node:fs')).promises.readFile(zipPath)), 'wing.zip');
console.log('cosmetic:', cos.id, 'category:', cos.classification.category);
console.log('attachment:', JSON.stringify(cos.attachment));

// sneak pose: lean the body + head forward like vanilla (~0.5 rad about X at the body pivot? vanilla crouch rotates at y=24... approximate)
const sneakPose = new Map(REST_POSE);
function rotPose(bone: string, xRot: number, dy = 0): void {
  const b = PERSONA_RIG.find((p) => p.name === bone)!;
  const w = sneakPose.get(bone) ?? { r: [1,0,0, 0,1,0, 0,0,1] as number[], t: [...b.pivot] as [number,number,number], s: [1,1,1] as [number,number,number] };
  const c = Math.cos(xRot), s = Math.sin(xRot);
  // rotation about X axis at pivot
  const pivot = w.t;
  const r = [1,0,0, 0,c,-s, 0,s,c];
  sneakPose.set(bone, { r: r as unknown as number[], t: [pivot[0], pivot[1] + dy, pivot[2]] as [number,number,number], s: w.s });
}
// vanilla-ish sneak: body+head lean ~28deg forward, arms/legs follow, whole thing shifts
for (const bone of ['head', 'body', 'rightArm', 'leftArm']) rotPose(bone, 0.5);
for (const bone of ['rightLeg', 'leftLeg']) rotPose(bone, 0.0, 0);

const views: Array<[string, IconOptions]> = [
  ['back', { yaw: 180, pitch: 10 }],
  ['front', { yaw: 0, pitch: 10 }],
  ['front-close', { yaw: 0, pitch: 3 }],
  ['side', { yaw: 90, pitch: 5 }],
];
for (const [name, opts] of views) {
  const png = renderOnPlayer(cos, opts, { override: undefined });
  writeFileSync(`${outPrefix}-${cos.id}-${name}.png`, png);
  console.log('wrote', `${outPrefix}-${cos.id}-${name}.png`);
}
// sneak views
for (const [name, opts] of [['sneak-back', { yaw: 180, pitch: 10 }], ['sneak-front', { yaw: 0, pitch: 10 }]] as Array<[string, IconOptions]>) {
  // render manually: mannequin quads with sneak pose + cosmetic quads with same pose-ish (cosmetic attachment is static; we just render the player)
  const quads = [...mannequinQuads(sneakPose, false)];
  const png = renderQuads(quads, { yaw: opts.yaw, pitch: opts.pitch, bounds: [[-14,-2,-14],[14,36,14]] } as IconOptions);
  writeFileSync(`${outPrefix}-${cos.id}-${name}.png`, png);
  console.log('wrote', `${outPrefix}-${cos.id}-${name}.png`, '(player only, sneak)');
}

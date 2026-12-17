// Debug: verify poseModel actually changes the rendered geometry for back pieces.
import { inspectPersonaZip } from '../src/source/inspect.js';
import { readFileSync } from 'node:fs';
import { renderOnPlayer } from '../src/render/mannequin.js';
import { animatesModelBones, poseModel, synthesizeAmbientAnimation } from '../src/animation/synth.js';
import { collectQuads } from '../src/render/rasterizer.js';

const buf = readFileSync('/tmp/personas/Magic_Butterfly_Wings_(persona).zip');
const cos = await inspectPersonaZip(new Uint8Array(buf), 'Magic_Butterfly_Wings_(persona).zip');
console.log('animations:', cos.animations.map(a => ({ name: a.name, len: a.length, tracks: a.tracks.map(t => ({ bone: t.bone, kfs: t.rotation.length })) })));
const model = cos.models.find(m => m.identifier === cos.primaryModelId);
console.log('model bones:', model.bones.map(b => ({ name: b.name, pivot: b.pivot, rot: b.rotation, cubes: b.cubes.length })));
const anim = cos.animations.find(a => animatesModelBones(a, model));
if (!anim) { console.log('NO ANIMATION ON MODEL BONES'); process.exit(0); }
const rest = collectQuads(model, cos.textures, {});
const posed = collectQuads(poseModel(model, anim, 0.4), cos.textures, {});
let maxMove = 0;
for (let i = 0; i < rest.length; i++) {
  for (let k = 0; k < 4; k++) {
    const d = Math.hypot(rest[i].p[k][0] - posed[i].p[k][0], rest[i].p[k][1] - posed[i].p[k][1], rest[i].p[k][2] - posed[i].p[k][2]);
    maxMove = Math.max(maxMove, d);
  }
}
console.log('quads:', rest.length, '| max vertex movement at t=0.4:', maxMove.toFixed(2), 'px');
// Also render two PNGs and compare
const a = renderOnPlayer(cos, { size: 256, yaw: 150 }, { time: 0 });
const b = renderOnPlayer(cos, { size: 256, yaw: 150 }, { time: 0.4 });
console.log('render sizes:', a.length, b.length, 'identical:', Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0);

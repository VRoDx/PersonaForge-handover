// Prints baked emote rotations for a sanity check of sign conventions (Bedrock value → ItemsAdder file value should be equal).
import { inspectUpload, convertCosmetic, buildEmoteFile } from '../packages/engine/src/index.js';
import { syntheticEmote } from '../packages/engine/test/helpers.js';

const [wave] = (await inspectUpload(await syntheticEmote(), 'Wave (persona).zip')).cosmetics;
const conv = convertCosmetic(wave, { mcVersion: '1.21.4', namespace: 'persona' });
const doc = buildEmoteFile([conv.emote!]) as any;
const a = doc.animations[0];
for (const b of ['pbody_2', 'parm_right_4', 'phead_0', 'pleg_left_1']) console.log(b, JSON.stringify(a.bones[b].keyframes[10]));
console.log(Object.keys(a), a.maxDistance, a.loopMode);

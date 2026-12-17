import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  IA_PLAYER_RIG,
  buildPlayerAnimations,
  restPoseMatchesTemplate,
  type IaEmoteInput,
  type IaLocalPose,
} from '../src/animation/iaPlayerAnimations.js';

const restBones = JSON.parse(
  readFileSync(new URL('./fixtures/ia-player-rest.json', import.meta.url), 'utf8'),
) as Array<{ name: string; pos: number[]; rot: number[] }>;

const identity = (name: string, length = 1, loop = false): IaEmoteInput => ({ name, length, loop, sample: () => undefined });
const pose = (p: Partial<IaLocalPose>): IaLocalPose => ({ rotation: [0, 0, 0], position: [0, 0, 0], scale: [1, 1, 1], ...p });

type Kf = { pos: number[]; rot: number[]; scale: number[]; scale_str: string };
const frames = (json: unknown, anim: string, bone: string): Kf[] =>
  (json as any).animations.find((a: any) => a.name === anim).bones[bone].keyframes;

describe('iaPlayerAnimations', () => {
  it('reproduces the shipped rest pose with an identity emote', () => {
    const { json } = buildPlayerAnimations([identity('still')]);
    expect(restPoseMatchesTemplate(json, { bones: restBones })).toEqual({ ok: true, maxPosError: 0, maxRotError: 0 });
    const b = (json as any).bones.map((x: any) => x.name);
    expect(b).toEqual(['hat_slot', 'left_arm_slot', 'right_arm_slot', 'phead_0', 'parm_left_3', 'pbody_2', 'pleg_left_1', 'pleg_right_5', 'parm_right_4']);
    expect(IA_PLAYER_RIG.map((r) => r.name)).toContain('main');
    // identity frames equal the rest pose
    for (const r of restBones) expect(frames(json, 'still', r.name)[0]).toMatchObject({ pos: r.pos, rot: r.rot });
  });

  it('writes the expected structure and frame counts', () => {
    const { json, frameCounts, warnings } = buildPlayerAnimations([
      identity('once_1s', 1, false),
      identity('loop_2s', 2, true),
      identity('walk_like', 0.8, true),
    ]);
    expect(warnings).toEqual([]);
    expect(frameCounts).toEqual({ once_1s: 21, loop_2s: 40, walk_like: 16 }); // float-accumulated 0.05 steps, as the plugin
    const j = json as any;
    expect(Object.keys(j)).toEqual(['bones', 'animations', 'rotationMode']);
    expect(j.rotationMode).toBe('precise');
    const a = j.animations[0];
    expect(a).toMatchObject({ name: 'once_1s', animType: 'other', loopMode: 'once', length: 1, maxDistance: 1.5 });
    expect(Object.keys(a.bones)).toHaveLength(9);
    expect(a.bones.phead_0.keyframes).toHaveLength(21);
    expect(a.effects.sounds.keyframes).toHaveLength(21);
    expect(a.effects.particles.keyframes[0]).toEqual([]);
    expect(a.bones.pbody_2.keyframes[0]).toEqual({ pos: [0, -1.163, 0], rot: [0, 0, 0], scale_str: '1-1-1', scale: [1, 1, 1] });
    expect(j.animations[1].loopMode).toBe('loop');
  });

  it('flips signs like the plugin: keyframe x rotation 30° → rot.x -30 and moves child pivots', () => {
    const head30: IaEmoteInput = {
      ...identity('nod'),
      sample: (bone) => (bone === 'phead_0' ? pose({ rotation: [30, 0, 0] }) : undefined),
    };
    const { json } = buildPlayerAnimations([head30]);
    const head = frames(json, 'nod', 'phead_0')[0]!;
    expect(head.rot).toEqual([-30, 0, 0]);
    expect(head.pos).toEqual([0, -0.413, 0]); // pivot itself does not move
    const hat0 = (json as any).bones.find((b: any) => b.name === 'hat_slot').pos as number[];
    const hat = frames(json, 'nod', 'hat_slot')[0]!;
    expect(hat.rot).toEqual([-30, 0, 0]); // child inherits world rotation
    expect(Math.abs(hat.pos[2]! - hat0[2]!)).toBeGreaterThan(0.01); // swung about the head pivot
    expect(hat.pos[0]).toBe(hat0[0]);
    // unrelated bones untouched
    expect(frames(json, 'nod', 'pleg_left_1')[0]!.pos).toEqual([0.1125, -1.163, 0]);
  });

  it('applies positional and scale keyframes in the plugin convention', () => {
    const { json } = buildPlayerAnimations([
      { ...identity('move'), sample: (b) => (b === 'pbody_2' ? pose({ position: [16, 16, 0], scale: [2, 2, 2] }) : undefined) },
    ]);
    const body = frames(json, 'move', 'pbody_2')[0]!;
    expect(body.pos).toEqual([1, -0.163, 0]); // +x keyframe → +x output (BB mesh -x, then negated); +y up
    expect(body.scale_str).toBe('2-2-2');
    const arm = frames(json, 'move', 'parm_left_3')[0]!;
    expect(arm.pos[0]).toBeCloseTo(1 + 0.3219 * 2, 3); // scale grows the offset from the parent pivot
  });
});

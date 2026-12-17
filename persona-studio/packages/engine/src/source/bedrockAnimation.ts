import type { Diagnostic, Interpolation, IrAnimation, IrBoneTrack, IrKeyframe, Vec3 } from '../ir/types.js';
import { evalMolang } from '../animation/molang.js';

type Channel = 'rotation' | 'position' | 'scale';
/** Bedrock → Blockbench sign convention (Blockbench negates rotation X/Y and position X on import). */
const SIGN: Record<Channel, Vec3> = { rotation: [-1, -1, 1], position: [-1, 1, 1], scale: [1, 1, 1] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function readVec(raw: unknown, channel: Channel, time: number, unknown: Set<string>, bad: string[]): { v: Vec3; src: (string | null)[]; hasExpr: boolean } {
  const arr: unknown[] = Array.isArray(raw) ? raw : [raw, raw, raw];
  const sign = SIGN[channel];
  const v: Vec3 = [0, 0, 0];
  const src: (string | null)[] = [null, null, null];
  let hasExpr = false;
  for (let i = 0; i < 3; i++) {
    const c = arr[i];
    if (typeof c === 'number') v[i] = c * sign[i];
    else if (typeof c === 'string') {
      hasExpr = true; src[i] = c;
      try { v[i] = evalMolang(c, { animTime: time, unknown }) * sign[i]; } catch (e) { bad.push(`${c}: ${(e as Error).message}`); }
    } else if (c === undefined && channel === 'scale') v[i] = 1;
  }
  return { v, src, hasExpr };
}

function parseChannel(raw: unknown, channel: Channel, unknown: Set<string>, bad: string[]): IrKeyframe[] {
  const sign = SIGN[channel];
  const mk = (time: number, pre: unknown, post: unknown, interpolation: Interpolation): IrKeyframe => {
    const a = readVec(pre, channel, time, unknown, bad);
    const b = readVec(post, channel, time, unknown, bad);
    const kf: IrKeyframe = { time, pre: a.v, post: b.v, interpolation };
    if (a.hasExpr || b.hasExpr) {
      kf.expressions = [...a.src, ...b.src].filter((s): s is string => !!s).filter((s, i, l) => l.indexOf(s) === i);
      kf.molang = { pre: a.src, post: b.src, sign };
    }
    return kf;
  };
  if (!isObj(raw)) return [mk(0, raw, raw, 'linear')];
  if ('pre' in raw || 'post' in raw) return [mk(0, raw.pre ?? raw.post, raw.post ?? raw.pre, raw.lerp_mode === 'catmullrom' ? 'catmullrom' : 'linear')];
  const out: IrKeyframe[] = [];
  for (const [k, val] of Object.entries(raw)) {
    const time = Number(k);
    if (!Number.isFinite(time)) { bad.push(`keyframe time "${k}"`); continue; }
    if (isObj(val)) {
      const interp: Interpolation = val.lerp_mode === 'catmullrom' ? 'catmullrom' : val.lerp_mode === 'step' ? 'step' : 'linear';
      out.push(mk(time, val.pre ?? val.post, val.post ?? val.pre, interp));
    } else out.push(mk(time, val, val, 'linear'));
  }
  return out.sort((a, b) => a.time - b.time);
}

/** Parses a Bedrock animation file (animations map) into IR animations. */
export function parseBedrockAnimations(doc: unknown, diagnostics: Diagnostic[], file: string): IrAnimation[] {
  const out: IrAnimation[] = [];
  if (!isObj(doc) || !isObj(doc.animations)) {
    diagnostics.push({ level: 'error', code: 'animation.invalid', message: `${file} has no "animations" object` });
    return out;
  }
  for (const [name, raw] of Object.entries(doc.animations)) {
    if (!isObj(raw)) { diagnostics.push({ level: 'error', code: 'animation.invalid', message: `${name} in ${file} is not an object` }); continue; }
    const unknown = new Set<string>();
    const bad: string[] = [];
    const tracks: IrBoneTrack[] = [];
    let maxTime = 0;
    for (const [bone, braw] of Object.entries(isObj(raw.bones) ? raw.bones : {})) {
      if (!isObj(braw)) continue;
      const tr: IrBoneTrack = { bone, rotation: [], position: [], scale: [] };
      for (const ch of ['rotation', 'position', 'scale'] as Channel[]) {
        if (braw[ch] !== undefined) tr[ch] = parseChannel(braw[ch], ch, unknown, bad);
        for (const k of tr[ch]) maxTime = Math.max(maxTime, k.time);
      }
      tracks.push(tr);
    }
    const warnings: string[] = [];
    if (unknown.size) warnings.push(`Unknown Molang variables evaluate to 0: ${[...unknown].join(', ')}`);
    if (bad.length) warnings.push(`Unparseable values ignored: ${bad.slice(0, 5).join('; ')}`);
    const length = typeof raw.animation_length === 'number' ? raw.animation_length : maxTime;
    if (typeof raw.animation_length !== 'number') warnings.push(`No animation_length; using the last keyframe time (${maxTime}s)`);
    const loop = raw.loop === true ? true : raw.loop === 'hold_on_last_frame' ? 'hold_on_last_frame' : false;
    if (warnings.length) diagnostics.push({ level: 'warning', code: 'animation.partial', message: `${name}: ${warnings.join(' ')}` });
    out.push({ name, length, loop, overridePrevious: raw.override_previous_animation === true, tracks, convention: 'blockbench', warnings });
  }
  return out;
}

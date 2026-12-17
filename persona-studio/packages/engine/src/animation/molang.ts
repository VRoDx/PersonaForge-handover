/**
 * Small Molang expression evaluator covering what persona animations use:
 * arithmetic, comparisons, ternaries, math.* functions (trig in degrees) and time queries.
 * Unknown variables/queries evaluate to 0 and are reported through `unknown`.
 */
export interface MolangEnv { animTime: number; lifeTime?: number; unknown?: Set<string> }

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_.]*)|(&&|\|\||==|!=|<=|>=|\?\?|[-+*/()<>!?:,;]))/gy;
  let m: RegExpExecArray | null;
  let last = 0;
  while (last < src.length && (m = re.exec(src))) {
    if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'id', v: m[2].toLowerCase() });
    else out.push({ t: 'op', v: m[3] });
    last = re.lastIndex;
  }
  if (src.slice(last).trim()) throw new Error(`Unexpected token in Molang: ${src.slice(last, last + 12)}`);
  return out;
}

const D = Math.PI / 180;
const FUNCS: Record<string, (...a: number[]) => number> = {
  'math.sin': (a) => Math.sin(a * D), 'math.cos': (a) => Math.cos(a * D), 'math.abs': Math.abs, 'math.sqrt': Math.sqrt,
  'math.floor': Math.floor, 'math.ceil': Math.ceil, 'math.round': Math.round, 'math.trunc': Math.trunc,
  'math.pow': Math.pow, 'math.exp': Math.exp, 'math.ln': Math.log, 'math.min': Math.min, 'math.max': Math.max,
  'math.mod': (a, b) => a % b, 'math.clamp': (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
  'math.lerp': (a, b, t) => a + (b - a) * t, 'math.asin': (a) => Math.asin(a) / D, 'math.acos': (a) => Math.acos(a) / D,
  'math.atan': (a) => Math.atan(a) / D, 'math.atan2': (a, b) => Math.atan2(a, b) / D,
  'math.hermite_blend': (t) => 3 * t * t - 2 * t * t * t,
};

export function evalMolang(src: string, env: MolangEnv): number {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v;
  const eat = (v: string) => { if (!isOp(v)) throw new Error(`Expected ${v} in Molang: ${src}`); i++; };

  function primary(): number {
    const t = toks[i++];
    if (!t) throw new Error(`Unexpected end of Molang: ${src}`);
    if (t.t === 'num') return t.v;
    if (t.t === 'op') {
      if (t.v === '(') { const v = ternary(); eat(')'); return v; }
      if (t.v === '-') return -primary();
      if (t.v === '+') return primary();
      if (t.v === '!') return primary() ? 0 : 1;
      throw new Error(`Unexpected ${t.v} in Molang: ${src}`);
    }
    const name = t.v.replace(/^q\./, 'query.').replace(/^v\./, 'variable.').replace(/^t\./, 'temp.');
    if (isOp('(')) {
      i++;
      const args: number[] = [];
      if (!isOp(')')) { args.push(ternary()); while (isOp(',')) { i++; args.push(ternary()); } }
      eat(')');
      const f = FUNCS[name];
      if (f) return f(...args);
      env.unknown?.add(name);
      return 0;
    }
    if (name === 'query.anim_time') return env.animTime;
    if (name === 'query.life_time') return env.lifeTime ?? env.animTime;
    if (name === 'query.delta_time') return 0.05;
    if (name === 'math.pi') return Math.PI;
    if (name === 'true') return 1;
    if (name === 'false') return 0;
    env.unknown?.add(name);
    return 0;
  }
  function mulDiv(): number { let v = primary(); while (isOp('*') || isOp('/')) { const o = toks[i++].v as string; const r = primary(); v = o === '*' ? v * r : v / r; } return v; }
  function addSub(): number { let v = mulDiv(); while (isOp('+') || isOp('-')) { const o = toks[i++].v as string; const r = mulDiv(); v = o === '+' ? v + r : v - r; } return v; }
  function cmp(): number {
    let v = addSub();
    while (peek()?.t === 'op' && ['<', '>', '<=', '>=', '==', '!='].includes(peek()!.v as string)) {
      const o = toks[i++].v as string; const r = addSub();
      v = (o === '<' ? v < r : o === '>' ? v > r : o === '<=' ? v <= r : o === '>=' ? v >= r : o === '==' ? v === r : v !== r) ? 1 : 0;
    }
    return v;
  }
  function logic(): number { let v = cmp(); while (isOp('&&') || isOp('||')) { const o = toks[i++].v as string; const r = cmp(); v = (o === '&&' ? v && r : v || r) ? 1 : 0; } return v; }
  function ternary(): number {
    const c = logic();
    if (isOp('?')) { i++; const a = ternary(); if (isOp(':')) { i++; const b = ternary(); return c ? a : b; } return c ? a : 0; }
    return c;
  }
  let v = ternary();
  while (isOp(';')) { i++; if (i < toks.length) v = ternary(); }
  if (i < toks.length) throw new Error(`Trailing tokens in Molang: ${src}`);
  return Number.isFinite(v) ? v : 0;
}

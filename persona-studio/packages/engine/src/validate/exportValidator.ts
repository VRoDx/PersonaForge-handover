import * as yaml from 'js-yaml';
import { PNG } from 'pngjs';
import { rotationModeFor, type JavaModel } from '../convert/javaModel.js';
import type { ExportResult, ExportTarget } from '../exporters/common.js';

export interface ValidationIssue { level: 'error' | 'warning'; file?: string; cosmetic?: string; message: string }
export interface ValidationReport { ok: boolean; checks: number; issues: ValidationIssue[]; summary: string }

const text = (v: Uint8Array | string) => (typeof v === 'string' ? v : Buffer.from(v).toString('utf8'));
const FACES = ['north', 'east', 'south', 'west', 'up', 'down'];
const DISPLAY = ['thirdperson_righthand', 'thirdperson_lefthand', 'firstperson_righthand', 'firstperson_lefthand', 'gui', 'head', 'ground', 'fixed', 'on_shelf'];

/**
 * Structural validation of an export package: every file parses, every model obeys the target client's
 * limits, every texture and model reference resolves inside the package, and every source ZIP is accounted for.
 * It cannot prove in-game behaviour.
 */
export function validateExport(result: ExportResult, target: ExportTarget, expectedCosmetics: number): ValidationReport {
  const issues: ValidationIssue[] = [];
  let checks = 0;
  const check = (cond: boolean, level: 'error' | 'warning', message: string, file?: string, cosmetic?: string) => {
    checks++;
    if (!cond) issues.push({ level, file, cosmetic, message });
  };
  const mode = rotationModeFor(target.mcVersion);
  const paths = [...result.files.keys()];
  const pathSet = new Set(paths);
  const pngSize = new Map<string, { w: number; h: number }>();

  for (const p of paths) {
    check(!p.includes('..') && !p.startsWith('/') && !p.includes('\\'), 'error', 'Unsafe path in package', p);
    if (/\/(assets|pack\/models|pack\/textures)\//.test(p)) {
      const rel = p.slice(p.search(/\/(assets|pack\/models|pack\/textures)\//));
      // .player_animations is a dotfile by design
      check(/^[a-z0-9/._-]+$/.test(rel), 'error', 'Resource paths must be lowercase a-z, 0-9, / . _ -', p);
    }
    const v = result.files.get(p)!;
    if (p.endsWith('.png')) {
      try {
        const png = PNG.sync.read(Buffer.from(typeof v === 'string' ? Buffer.from(v) : v));
        pngSize.set(p, { w: png.width, h: png.height });
        check(png.width > 0 && png.height > 0, 'error', 'Empty PNG', p);
      } catch (e) { check(false, 'error', `PNG does not decode: ${(e as Error).message}`, p); }
    }
  }

  const resolveTexture = (ref: string): string | undefined => {
    const [ns, path] = ref.includes(':') ? ref.split(':') : ['minecraft', ref];
    return paths.find((p) => p.endsWith(`/assets/${ns}/textures/${path}.png`)) ?? (ns === 'minecraft' ? paths.find((p) => p.endsWith(`/pack/textures/${path}.png`)) : undefined);
  };
  const resolveModel = (ref: string): string | undefined => {
    const [ns, path] = ref.includes(':') ? ref.split(':') : ['minecraft', ref];
    if (path.startsWith('item/generated')) return 'vanilla';
    return paths.find((p) => p.endsWith(`/assets/${ns}/models/${path}.json`))
      ?? (ns === 'minecraft' ? paths.find((p) => p.endsWith(`/pack/models/${path}.json`) || p.endsWith(`/assets/${target.namespace}/models/${path}.json`)) : undefined);
  };
  /** Resolves an armor layer reference from any plugin config format to its texture file. */
  const resolveEquipmentTexture = (ref: string, key: string): string | undefined => {
    const [ns, path] = ref.includes(':') ? ref.split(':') : [target.namespace, ref];
    // ItemsAdder: contents/<ns>/textures/armor/<set>/layer_1.png
    if (paths.some((p) => p.endsWith(`/contents/${ns}/textures/${path}.png`))) return 'ia';
    // Nexo: pack assets texture path
    if (paths.some((p) => p.endsWith(`/assets/${ns}/textures/${path}.png`))) return 'nexo';
    // CraftEngine: entity/equipment prefix is stripped; texture lives at textures/entity/equipment/<layer>/<name>.png
    if ((key === 'humanoid' || key === 'humanoid_leggings') && path.includes('entity/equipment/')) {
      if (paths.some((p) => p.endsWith(`/assets/${ns}/textures/${path}.png`))) return 'ce';
    }
    // Oraxen: armor textures under pack/textures/armor/ with <prefix>_armor_layer_N suffix convention
    if (key.startsWith('layer') && paths.some((p) => p.endsWith(`/pack/textures/armor/${path}.png`))) return 'oraxen';
    return undefined;
  };

  for (const p of paths) {
    const v = result.files.get(p)!;
    if (p.endsWith('.yml')) {
      let doc: unknown;
      try { doc = yaml.load(text(v)); check(typeof doc === 'object' && doc !== null, 'error', 'YAML is empty', p); } catch (e) { check(false, 'error', `YAML does not parse: ${(e as Error).message}`, p); continue; }
      check(!text(v).includes('\t'), 'error', 'YAML contains tab characters', p);
      // model references inside plugin configs
      const walk = (node: unknown, key: string, parent = '') => {
        if (typeof node === 'string') {
          if ((key === 'model' || key === 'path' || key === 'model_path' || key === 'gui_model') && /^[a-z0-9_.:/-]+$/.test(node) && node.includes('/')) {
            const ref = key === 'model_path' ? `${target.namespace}:${node}` : node;
            if (parent.endsWith('equippable')) {
              // Oraxen component armor: the equippable "model" is the generated equipment asset id, not a model file.
              check(!!resolveEquipmentTexture(`${node}_armor_layer_1`, 'layer_1') || paths.some((x) => /assets\/[^/]+\/equipment\//.test(x)), 'error', `equippable model ${node} has no armor textures in the package`, p);
            } else {
              check(!!resolveModel(ref), 'error', `Config references model ${node}, which is not in the package`, p);
            }
          }
          if (key === 'icon' && /^[a-z0-9_./-]+$/.test(node)) {
            check(paths.some((x) => x.endsWith(`/assets/${target.namespace}/textures/${node}.png`)), 'error', `Icon texture ${node} is not in the package`, p);
          }
          if (key === 'item_model') {
            const [ns, path] = node.split(':');
            check(paths.some((x) => x.endsWith(`/assets/${ns}/items/${path}.json`)), 'error', `item_model ${node} has no item definition in the package`, p);
          }
          if (key === 'model-id') {
            const [ns, path] = node.split(':');
            check(paths.some((x) => x.endsWith(`/assets/${ns}/items/${path}.json`)), 'error', `model-id ${node} has no item definition in the package`, p);
          }
          if ((key === 'layer_1' || key === 'layer1' || key === 'layer_2' || key === 'layer2' || key === 'humanoid' || key === 'humanoid_leggings') && /^[a-z0-9_.:/-]+$/.test(node) && node.includes('/')) {
            check(!!resolveEquipmentTexture(node, key), 'error', `Armor layer texture ${node} is not in the package`, p);
          }
          if (key === 'asset_id' && /^[a-z0-9_]+:[a-z0-9_/]+$/.test(node) && !node.startsWith('minecraft:')) {
            const [ans, apath] = node.split(':');
            check(paths.some((x) => x.endsWith(`/assets/${ans}/equipment/${apath}.json`)) || paths.some((x) => x.includes(`${ans}/textures/entity/equipment/`) || x.includes(`${ans}/textures/armor/`)), 'warning', `equippable asset_id ${node} has no equipment asset or armor texture in the package (the plugin may generate it)`, p);
          }
        } else if (Array.isArray(node)) node.forEach((n) => walk(n, key, parent));
        else if (node && typeof node === 'object') for (const [k, n] of Object.entries(node)) walk(n, k, parent ? `${parent}.${k}` : k);
      };
      walk(doc, '');
    } else if (p.endsWith('.mcmeta')) {
      try {
        const m = JSON.parse(text(v));
        if (p.endsWith('.png.mcmeta')) {
          const size = pngSize.get(p.slice(0, -7));
          check(!!size, 'error', 'mcmeta without its texture', p);
          const a = m.animation;
          check(!!a && typeof a.frametime === 'number' && a.frametime >= 1, 'error', 'Animation mcmeta needs a frametime >= 1', p);
          if (size && a) {
            const fh = a.height ?? size.w, fw = a.width ?? size.w;
            check(size.h % fh === 0 && size.w % fw === 0 && size.h / fh > 1, 'error', `Animated sheet ${size.w}x${size.h} is not a whole number of ${fw}x${fh} frames`, p);
          }
        }
      } catch (e) { check(false, 'error', `mcmeta does not parse: ${(e as Error).message}`, p); }
    } else if (p.endsWith('.json') || p.endsWith('.player_animations')) {
      let doc: unknown;
      try { doc = JSON.parse(text(v)); checks++; } catch (e) { check(false, 'error', `JSON does not parse: ${(e as Error).message}`, p); continue; }
      if (/\/models\/.*\.json$/.test(p) && !p.includes('/_persona_studio/')) {
        const flat = doc as { parent?: string; textures?: Record<string, string>; elements?: unknown };
        if (flat.parent && !flat.elements) {
          // flat inventory picture: item/generated + one texture layer
          check(/item\/generated$/.test(flat.parent) && !!flat.textures?.layer0 && !!resolveTexture(flat.textures.layer0), 'error', 'Icon model must be item/generated with an existing layer0 texture', p);
        } else validateModel(doc as JavaModel, p);
      }
      if (/\/assets\/[^/]+\/items\/.*\.json$/.test(p)) {
        const refs: string[] = [];
        const collect = (n: unknown) => {
          if (!n || typeof n !== 'object') return;
          const o = n as Record<string, unknown>;
          if (o.type === 'minecraft:model' && typeof o.model === 'string') refs.push(o.model);
          for (const v of Object.values(o)) if (Array.isArray(v)) v.forEach(collect); else collect(v);
        };
        collect((doc as { model?: unknown }).model);
        check(refs.length > 0, 'error', 'Item definition references no model', p);
        for (const ref of refs) check(!!resolveModel(ref), 'error', `Item definition points at a missing model (${ref})`, p);
      }
      if (p.endsWith('.player_animations')) {
        const d = doc as { bones?: unknown[]; animations?: Array<{ name: string; length: number; bones: Record<string, { keyframes: unknown[] }> }> };
        check(Array.isArray(d.bones) && d.bones.length === 9, 'error', 'Emote file must list the 9 built-in player bones', p);
        for (const a of d.animations ?? []) {
          const counts = new Set(Object.values(a.bones).map((b) => b.keyframes.length));
          check(counts.size === 1 && [...counts][0] > 1, 'error', `Emote ${a.name}: every bone needs the same number (>1) of frames`, p);
          check(/^[a-z0-9_]+$/.test(a.name), 'error', `Emote name ${a.name} must be lowercase a-z, 0-9, _`, p);
        }
      }
    } else if (p.endsWith('.bbmodel')) {
      try {
        const d = JSON.parse(text(v));
        check(d.meta?.format_version === '5.0' && typeof d.meta?.model_format === 'string', 'error', 'bbmodel meta is incomplete', p);
        const ids = new Set<string>((d.elements ?? []).map((e: { uuid: string }) => e.uuid));
        const groupIds = new Set<string>((d.groups ?? []).map((g: { uuid: string }) => g.uuid));
        let dangling = 0;
        const walk = (n: unknown) => {
          if (typeof n === 'string') { if (!ids.has(n)) dangling++; }
          else if (n && typeof n === 'object') { const o = n as { uuid: string; children?: unknown[] }; if (!groupIds.has(o.uuid)) dangling++; (o.children ?? []).forEach(walk); }
        };
        (d.outliner ?? []).forEach(walk);
        check(dangling === 0, 'error', `bbmodel outliner has ${dangling} dangling reference(s)`, p);
        const maxTex = (d.textures ?? []).length;
        const bad = (d.elements ?? []).some((e: { faces: Record<string, { texture: number | null | false }> }) => Object.values(e.faces).some((f) => typeof f.texture === 'number' && (f.texture < 0 || f.texture >= maxTex)));
        check(!bad, 'error', 'bbmodel face references a texture index that does not exist', p);
      } catch (e) { check(false, 'error', `bbmodel does not parse: ${(e as Error).message}`, p); }
    }
  }

  function validateModel(m: JavaModel, p: string) {
    check(Array.isArray(m.elements) && m.elements.length > 0, 'error', 'Model has no elements', p);
    const texKeys = new Set(Object.keys(m.textures ?? {}));
    for (const [k, ref] of Object.entries(m.textures ?? {})) check(!!resolveTexture(ref), 'error', `Texture #${k} (${ref}) is not in the package`, p);
    let bounds = true, rot = true, uv = true, tex = true;
    for (const e of m.elements ?? []) {
      for (const c of [...e.from, ...e.to]) if (!(c >= -16 && c <= 32)) bounds = false;
      for (let i = 0; i < 3; i++) if (e.from[i] > e.to[i]) bounds = false;
      if (e.rotation) {
        if ('axis' in e.rotation) {
          const a = e.rotation.angle;
          if (!['x', 'y', 'z'].includes(e.rotation.axis) || Math.abs(a) > 45) rot = false;
          if (mode === 'legacy_22_5' && Math.abs(a / 22.5 - Math.round(a / 22.5)) > 1e-6) rot = false;
        } else if (mode !== 'multi_axis') rot = false;
      }
      for (const [f, face] of Object.entries(e.faces)) {
        if (!FACES.includes(f)) uv = false;
        if (!face || face.uv.some((n) => !(n >= 0 && n <= 16))) uv = false;
        if (!face || !texKeys.has(face.texture.slice(1))) tex = false;
        if (face?.rotation !== undefined && ![0, 90, 180, 270].includes(face.rotation)) uv = false;
      }
    }
    check(bounds, 'error', 'Element coordinates must lie within -16..32 (the client refuses the model otherwise)', p);
    check(rot, 'error', `Element rotation is not valid for Minecraft ${target.mcVersion} (${mode})`, p);
    check(uv, 'error', 'Face UVs must lie within 0..16 and use 90° rotations', p);
    check(tex, 'error', 'A face uses a texture variable that the model does not define', p);
    for (const [ctx, d] of Object.entries(m.display ?? {})) {
      check(DISPLAY.includes(ctx), 'warning', `Unknown display context ${ctx}`, p);
      check(!d.translation || d.translation.every((n) => Math.abs(n) <= 80), 'error', `display.${ctx}.translation exceeds ±80 (the client clamps it)`, p);
      check(!d.scale || d.scale.every((n) => Math.abs(n) <= 4), 'error', `display.${ctx}.scale exceeds 4 (the client clamps it)`, p);
    }
  }

  // every cosmetic accounted for, exactly once
  check(result.reports.length === expectedCosmetics, 'error', `Report covers ${result.reports.length} cosmetics, expected ${expectedCosmetics}`);
  check(new Set(result.reports.map((r) => r.id)).size === result.reports.length, 'error', 'Duplicate cosmetic ids in the report');
  for (const r of result.reports) {
    for (const f of r.files) check(pathSet.has(f), 'error', `Reported file ${f} is missing from the package`, f, r.id);
    if (r.status === 'failed') check(false, 'error', 'Conversion failed', undefined, r.id);
    else if (r.status === 'unsupported') {
      const why = r.diagnostics.filter((d) => d.level !== 'info').map((d) => d.code).join(', ') || 'no reason recorded';
      check(false, 'warning', `Not exported for this plugin: ${why}`, undefined, r.id);
    } else check(r.files.length > 0, 'error', 'Exported cosmetic lists no files', undefined, r.id);
  }

  const errors = issues.filter((i) => i.level === 'error').length, warnings = issues.length - errors;
  return {
    ok: errors === 0, checks, issues,
    summary: `${checks} structural checks, ${errors} error(s), ${warnings} warning(s). Structural validation does not replace in-game testing.`,
  };
}

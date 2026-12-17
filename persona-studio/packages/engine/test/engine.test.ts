import { describe, expect, it } from 'vitest';
import * as yaml from 'js-yaml';
import {
  MC_VERSIONS, PLUGINS, UnsupportedTargetError, buildBbmodel, buildPackage, checkTarget, convertCosmetic, iconFor, inspectUpload, poseAt, readZip, renderOnPlayer,
  rotationModeFor, writeZip, type PluginId,
} from '../src/index.js';
import { evalMolang } from '../src/animation/molang.js';
import { parseLenientJson } from '../src/source/lenientJson.js';
import { detectLayout } from '../src/source/textures.js';
import { decodePng } from '../src/source/png.js';
import { safePath } from '../src/archive/safeZip.js';
import { findBundle, loadBundle, solidPng, syntheticBundle, syntheticHat, syntheticJavaPack } from './helpers.js';

const target = (plugin: PluginId, mcVersion = '1.21.4') => ({ plugin, pluginVersion: PLUGINS[plugin].versions[0], mcVersion, namespace: 'persona' });

describe('source inspection', () => {
  it('reads a bundle: one cosmetic per inner ZIP, variants kept together', async () => {
    const r = await inspectUpload(await syntheticBundle(), 'bundle.zip');
    expect(r.errors).toEqual([]);
    expect(r.cosmetics.map((c) => c.id).sort()).toEqual(['static_cap', 'test_hat', 'wave']);
    const hat = r.cosmetics.find((c) => c.id === 'test_hat')!;
    expect(hat.models).toHaveLength(4);
    expect(hat.primaryModelId).toBe('geometry.test.hat.medium');
    expect(hat.classification.category).toBe('head');
    expect(hat.metadata.officialTitle).toBe('Test Hat');
    expect(hat.textures[0]).toMatchObject({ frameCount: 4, frameWidth: 16, frameHeight: 16 });
    expect(hat.diagnostics.some((d) => d.code === 'json.repaired')).toBe(true);
    expect(r.sources.get('test_hat')).toBeInstanceOf(Uint8Array);
    const wave = r.cosmetics.find((c) => c.id === 'wave')!;
    expect(wave.content).toBe('animation_only');
    expect(wave.classification.category).toBe('emote');
  });

  it('mirrors Bedrock X and keeps ids unique across uploads', async () => {
    const zip = await syntheticHat();
    const a = await inspectUpload(zip, 'Test Hat (persona).zip');
    const b = await inspectUpload(zip, 'Test Hat (persona).zip', a.cosmetics.map((c) => c.id));
    expect(b.cosmetics[0].id).toBe('test_hat_2');
    // Bedrock cube origin x=3..6 becomes -6..-3
    const cube = a.cosmetics[0].models[0].bones[0].cubes[2];
    expect(cube.from[0]).toBe(-6); expect(cube.to[0]).toBe(-3);
    expect(cube.rotation).toEqual([0, 0, 22.5]);
  });

  it('rejects non-archives and path traversal', async () => {
    expect((await inspectUpload(new Uint8Array([1, 2, 3]), 'x.zip')).errors[0].error).toMatch(/Not a ZIP/);
    expect(() => safePath('../evil.meta.json')).toThrow(/Unsafe path/);
    expect(() => safePath('a/../../b')).toThrow(/Unsafe path/);
    expect(() => safePath('C:\\x')).toThrow(/Unsafe path/);
    expect(safePath('a\\b.json')).toBe('a/b.json');
    await expect(readZip(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).rejects.toThrow();
    const empty = await inspectUpload(await writeZip(new Map([['readme.txt', 'hi']])), 'x.zip');
    expect(empty.cosmetics).toHaveLength(0); expect(empty.errors).toHaveLength(1);
  });

  it('accepts archives with a root directory entry named "/"', async () => {
    // Central directory of a ZIP whose first entry is the directory "/" followed by one stored file.
    const file = (name: string, data: string) => {
      const n = Buffer.from(name), d = Buffer.from(data);
      const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(d.length, 18); local.writeUInt32LE(d.length, 22); local.writeUInt16LE(n.length, 26);
      const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(d.length, 20); central.writeUInt32LE(d.length, 24); central.writeUInt16LE(n.length, 28);
      return { local: Buffer.concat([local, n, d]), central, name: n };
    };
    const entries = [file('/', ''), file('texts/', ''), file('a.meta.json', '{}')];
    let offset = 0; const locals: Buffer[] = [], centrals: Buffer[] = [];
    for (const e of entries) { e.central.writeUInt32LE(offset, 42); locals.push(e.local); centrals.push(e.central, e.name); offset += e.local.length; }
    const cd = Buffer.concat(centrals);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    const out = await readZip(new Uint8Array(Buffer.concat([...locals, cd, end])));
    expect(out.map((e) => e.path)).toEqual(['a.meta.json']);
  });

  it('parses lenient JSON and Molang', () => {
    expect(parseLenientJson('\ufeff{ "a": [1, 2,], /* c */ "b": "x,}" , }').value).toEqual({ a: [1, 2], b: 'x,}' });
    expect(evalMolang('5+math.sin(q.anim_time*360)*1', { animTime: 0.25 })).toBeCloseTo(6);
    expect(evalMolang('q.anim_time > 1 ? 2 : -(3*2)', { animTime: 0 })).toBe(-6);
    const unknown = new Set<string>();
    expect(evalMolang('v.foo + 1', { animTime: 0, unknown })).toBe(1);
    expect([...unknown]).toEqual(['variable.foo']);
  });

  it('detects frame layouts instead of assuming vertical strips', () => {
    const img = (w: number, h: number) => decodePng(solidPng(w, h));
    expect(detectLayout(img(16, 64), 4, true)).toMatchObject({ frameCount: 4, frameHeight: 16, layout: { kind: 'vertical_strip' } });
    expect(detectLayout(img(64, 16), 4, true)).toMatchObject({ frameCount: 4, frameWidth: 16, layout: { kind: 'horizontal_strip' } });
    expect(detectLayout(img(32, 32), 4, true)).toMatchObject({ frameCount: 4, frameWidth: 16, layout: { kind: 'grid', columns: 2 } });
    expect(detectLayout(img(16, 48), undefined, undefined)).toMatchObject({ frameCount: 3, layout: { source: 'detected' } });
    expect(detectLayout(img(64, 64), undefined, undefined)).toMatchObject({ frameCount: 1, layout: { kind: 'single' } });
  });
});

describe('animation', () => {
  it('poses the rig and evaluates Molang per sample', async () => {
    const wave = (await inspectUpload(await syntheticBundle(), 'b.zip')).cosmetics.find((c) => c.id === 'wave')!;
    const a = wave.animations[0];
    expect(a.length).toBe(1);
    const mid = poseAt(a, 0.5);
    // root lifted by 2 + sin(180°) = 2
    expect(mid.get('root')!.t[1]).toBeCloseTo(2);
    // the hip leans; the head pivot (child of body, child of hip) moves with it
    expect(Math.abs(mid.get('head')!.t[2])).toBeGreaterThan(0.5);
    const arm = mid.get('rightArm')!;
    expect(Math.abs(arm.r[0])).toBeLessThan(0.9);
  });
});

describe('targets', () => {
  it('maps Minecraft versions to rotation rules', () => {
    expect(rotationModeFor('1.21.4')).toBe('legacy_22_5');
    expect(rotationModeFor('1.21.6')).toBe('single_axis_free');
    expect(rotationModeFor('1.21.11')).toBe('multi_axis');
    expect(rotationModeFor('26.3')).toBe('multi_axis');
  });
  it('refuses old Minecraft versions and unverified plugin versions', () => {
    expect(() => checkTarget(target('nexo', '1.20.4'))).toThrow(UnsupportedTargetError);
    expect(() => checkTarget({ ...target('oraxen'), pluginVersion: '9.9' })).toThrow(/not been verified/);
    expect(checkTarget({ ...target('oraxen'), pluginVersion: '9.9' }, true)).toHaveLength(1);
    expect(() => checkTarget({ ...target('oraxen'), namespace: 'Bad Name' })).toThrow(/Namespace/);
    for (const v of MC_VERSIONS) for (const p of Object.keys(PLUGINS) as PluginId[]) expect(checkTarget(target(p, v))).toEqual([]);
  });
});

describe('java pack sources', () => {
  it('converts an ItemsAdder-style Java pack: categories, animations, worn placement', async () => {
    const r = await inspectUpload(await syntheticJavaPack(), 'nexuspack.zip');
    expect(r.errors).toEqual([]);
    const ids = r.cosmetics.map((c) => c.id).sort();
    expect(ids).toEqual(['mypack_cape', 'mypack_necklace', 'mypack_sword', 'mypack_wings']);
    const wings = r.cosmetics.find((c) => c.id === 'mypack_wings')!;
    expect(wings.classification.category).toBe('back');
    expect(wings.metadata.displayName).toBe('Nexus Test Wings'); // from the ItemsAdder config
    expect(wings.models[0].bones[0].cubes).toHaveLength(2);
    // animated texture: 16x64 strip -> 4 frames, source frametime 5 kept
    const tex = wings.textures[0]!;
    expect(tex).toMatchObject({ frameCount: 4, frameWidth: 16, frameHeight: 16 });
    expect(tex.sourceFrameTime).toBe(5);
    // display.head inverse: translation [0,-13.5,6.25], scale 1.73047 -> player px
    const c0 = wings.models[0].bones[0].cubes[0];
    // element z 6..8 -> z_ir = 0.625*(1.73047*(z-8) + 6.25): z=6 -> 1.08, z=8 -> 4.34
    expect(c0.from[2]).toBeCloseTo(0.625 * (1.73047 * (6 - 8) + 6.25), 1);
    expect(c0.to[2]).toBeCloseTo(0.625 * (1.73047 * (8 - 8) + 6.25), 1);
    // element y 8..24 -> y_ir = 0.625*(1.73047*(y-8) - 13.5) + 28
    expect(c0.from[1]).toBeCloseTo(0.625 * (1.73047 * (8 - 8) - 13.5) + 28, 1);
    expect(c0.to[1]).toBeCloseTo(0.625 * (1.73047 * (24 - 8) - 13.5) + 28, 1);
    // uv scaled into frame texels and rotation kept
    const uv = Object.values(c0.faces)[0]!.uv;
    expect(uv).toEqual([0, 0, 16, 16]); // frame 16x16: uv * 1
    expect(c0.rotation[2]).toBeCloseTo(22.5, 3);
    // attachment keeps the authored position (no auto-lift on top)
    expect(wings.attachment.offset).toEqual([0, 0, 0]);

    const necklace = r.cosmetics.find((c) => c.id === 'mypack_necklace')!;
    expect(necklace.classification.category).toBe('head'); // worn on the head slot at the neck
    const sword = r.cosmetics.find((c) => c.id === 'mypack_sword')!;
    expect(['arms', 'body']).toContain(sword.classification.category); // held item -> display only
    const cape = r.cosmetics.find((c) => c.id === 'mypack_cape')!;
    const grid = cape.textures[0]!;
    expect(grid).toMatchObject({ frameCount: 6, frameWidth: 8, frameHeight: 12, layout: { kind: 'grid', columns: 3, rows: 2 } });
    expect(grid.sourceFrameTime).toBe(3);
  });

  it('exports the java pack with animated mcmeta and frame-space UVs for every plugin', async () => {
    const r = await inspectUpload(await syntheticJavaPack(), 'nexuspack.zip');
    const wings = r.cosmetics.find((c) => c.id === 'mypack_wings')!;
    const pkg = await buildPackage([wings], { ...target('itemsadder'), frameTime: undefined });
    const modelPath = 'ItemsAdder/contents/persona/resourcepack/assets/persona/models/item/persona/mypack_wings.json';
    const model = JSON.parse(pkg.files.get(modelPath) as string);
    const texPath = 'ItemsAdder/contents/persona/resourcepack/assets/persona/textures/item/persona/mypack_wings/wings.png';
    expect(pkg.files.has(texPath)).toBe(true);
    const mcmeta = JSON.parse(pkg.files.get(`${texPath}.mcmeta`) as string);
    expect(mcmeta.animation.frametime).toBe(5); // source mcmeta wins in auto mode
    const uvs = model.elements.flatMap((e: { faces: Record<string, { uv: number[] }> }) => Object.values(e.faces).map((f) => f.uv));
    expect(Math.max(...uvs.flat())).toBeLessThanOrEqual(16.0001); // UVs live inside one frame
    // explicit frame time overrides the source
    const pkg2 = await buildPackage([wings], { ...target('oraxen'), frameTime: 7 });
    const omc = JSON.parse(pkg2.files.get('Oraxen/pack/textures/persona/mypack_wings/wings.png.mcmeta') as string);
    expect(omc.animation.frametime).toBe(7);
    // the non-square grid texture is restacked vertically and gets width/height in its mcmeta
    const cape = r.cosmetics.find((c) => c.id === 'mypack_cape')!;
    const pkg3 = await buildPackage([cape], { ...target('itemsadder'), frameTime: undefined });
    const grid = JSON.parse(pkg3.files.get('ItemsAdder/contents/persona/resourcepack/assets/persona/textures/item/persona/mypack_cape/cape_grid.png.mcmeta') as string);
    expect(grid.animation).toMatchObject({ frametime: 3, width: 8, height: 12 });
    const gpng = decodePng(pkg3.files.get('ItemsAdder/contents/persona/resourcepack/assets/persona/textures/item/persona/mypack_cape/cape_grid.png') as Uint8Array);
    expect(gpng.width).toBe(8);
    expect(gpng.height).toBe(12 * 6); // frames restacked vertically: 6 rows of 8x12
  });

  it('round-trips persona -> java -> java pack -> persona without losing geometry or UVs', async () => {
    const hatZip = await syntheticHat();
    const hat = (await inspectUpload(hatZip, 'hat.zip')).cosmetics[0]!;
    const conv = convertCosmetic(hat, { mcVersion: '1.21.11', namespace: 'persona' });
    const wearable = conv.wearable!;
    // build a java pack from our own export
    const files = new Map<string, Uint8Array | string>();
    files.set('assets/persona/models/item/persona/test_hat.json', JSON.stringify(wearable.model));
    for (const t of conv.textures) {
      const rel = `assets/persona/textures/${t.path.split(':')[1]}`;
      files.set(`${rel}.png`, t.png);
      if (t.mcmeta) files.set(`${rel}.png.mcmeta`, JSON.stringify(t.mcmeta));
    }
    const packZip = await writeZip(files);
    const r2 = await inspectUpload(packZip, 'pack.zip');
    expect(r2.errors).toEqual([]);
    const back = r2.cosmetics[0]!;
    expect(back.classification.category).toBe('head');
    const orig = hat.models[0].bones.flatMap((b) => b.cubes);
    const rt = back.models[0].bones.flatMap((b) => b.cubes);
    expect(rt.length).toBe(orig.length);
    // same overall bounds in player space (rotations were exact multi-axis at 1.21.11; the 0.25 px slack is
    // the cube inflate, which Java item models cannot express)
    const bound = (cs: typeof orig) => {
      const m = [Infinity, Infinity, Infinity], M = [-Infinity, -Infinity, -Infinity];
      for (const c of cs) for (let k = 0; k < 3; k++) { m[k] = Math.min(m[k], c.from[k]); M[k] = Math.max(M[k], c.to[k]); }
      return [m, M];
    };
    const [o0, o1] = bound(orig);
    const [r0, r1] = bound(rt);
    for (let k = 0; k < 3; k++) {
      expect(r0[k]).toBeCloseTo(o0[k], 0);
      expect(r1[k]).toBeCloseTo(o1[k], 0);
    }
    // UVs stay in the frame's texel space
    for (const c of rt) for (const f of Object.values(c.faces)) {
      expect(f!.uv[0]).toBeGreaterThanOrEqual(-0.01);
      expect(f!.uv[2]).toBeLessThanOrEqual(hat.models[0].textureWidth + 0.01);
    }
  });
});

describe('packages', () => {
  it('exports the synthetic bundle for every plugin', async () => {
    const { cosmetics } = await inspectUpload(await syntheticBundle(), 'bundle.zip');
    for (const plugin of Object.keys(PLUGINS) as PluginId[]) {
      const pkg = await buildPackage(cosmetics, target(plugin, '1.21.11'));
      expect(pkg.validation.issues.filter((i) => i.level === 'error'), plugin).toEqual([]);
      expect(pkg.export.reports).toHaveLength(3);
      const hat = pkg.export.reports.find((r) => r.id === 'test_hat')!;
      expect(hat.status).toBe('wearable');
      const wave = pkg.export.reports.find((r) => r.id === 'wave')!;
      expect(wave.status).toBe(plugin === 'itemsadder' ? 'emote' : 'unsupported');
      const entries = await readZip(pkg.zip);
      expect(entries.some((e) => e.path === 'INSTALL.md')).toBe(true);
      expect(entries.some((e) => e.path === '_persona_studio/test_hat/test_hat.bbmodel')).toBe(true);
      for (const e of entries.filter((x) => x.path.endsWith('.yml'))) expect(() => yaml.load(Buffer.from(e.data).toString())).not.toThrow();
    }
  });

  it('writes plugin-specific item configs', async () => {
    const { cosmetics } = await inspectUpload(await syntheticBundle(), 'bundle.zip');
    const get = async (plugin: PluginId, path: string) => yaml.load((await buildPackage(cosmetics, target(plugin))).files.get(path) as string) as any;
    const ia = await get('itemsadder', 'ItemsAdder/contents/persona/configs/persona_cosmetics.yml');
    expect(ia.info.namespace).toBe('persona');
    expect(ia.items.test_hat).toMatchObject({ material: 'PAPER', graphics: { icon: 'item/persona/test_hat/hat', model: 'item/persona/test_hat' }, behaviours: { hat: true } });
    expect(ia.items.static_cap).toMatchObject({ material: 'PAPER', graphics: { icon: 'item/persona/static_cap/_icon', model: 'item/persona/static_cap' }, behaviours: { hat: true } });
    const emotes = await get('itemsadder', 'ItemsAdder/contents/persona/configs/persona_emotes.yml');
    expect(emotes.emotes.wave.id).toBe('wave');
    const ox = await get('oraxen', 'Oraxen/items/persona_cosmetics.yml');
    expect(ox.persona_test_hat).toMatchObject({ pack: { model: 'persona/test_hat', gui_model: 'persona/test_hat_icon' }, components: { equippable: { slot: 'HEAD' } } });
    const nx = await get('nexo', 'Nexo/items/persona_cosmetics.yml');
    expect(nx.persona_test_hat).toMatchObject({ Pack: { model: 'persona:item/persona/test_hat' }, Components: { equippable: { slot: 'HEAD' } } });
    expect(nx.persona_test_hat.Components.item_model).toBe('persona:test_hat');
    const ce = await get('craftengine', 'CraftEngine/resources/persona/configuration/persona/test_hat.yml');
    expect(ce.items['persona:test_hat']).toMatchObject({
      material: 'paper', data: { equippable: { slot: 'head' } },
      model: { type: 'minecraft:select', property: 'minecraft:display_context', cases: [{ when: ['gui'], model: { path: 'persona:item/persona/test_hat_icon' } }], fallback: { path: 'persona:item/persona/test_hat' } },
    });
    expect(ce.items['persona:test_hat']['item-name']).toBeUndefined();
    const hm = await get('hmccosmetics', 'HMCCosmetics/cosmetics/persona.yml');
    expect(hm.persona_test_hat).toMatchObject({ slot: 'HELMET', item: { material: 'PAPER', 'model-id': 'persona:persona/test_hat' } });
    expect(hm.persona_test_hat.height).toBeUndefined();
  });

  it('animated pieces use their flipbook as the inventory icon; static ones ship a rendered picture', async () => {
    const { cosmetics } = await inspectUpload(await syntheticBundle(), 'bundle.zip');
    const pic = await buildPackage(cosmetics, target('hmccosmetics'));
    // The animated hat's icon model points at the flipbook texture (its mcmeta ships beside it) — no static snapshot.
    expect(JSON.parse(pic.files.get('resourcepack/assets/persona/models/item/persona/test_hat_icon.json') as string)).toEqual({ parent: 'minecraft:item/generated', textures: { layer0: 'persona:item/persona/test_hat/hat' } });
    expect(pic.files.get('resourcepack/assets/persona/textures/item/persona/test_hat/_icon.png')).toBeUndefined();
    // The static cap keeps the rendered picture as its icon.
    const png = pic.files.get('resourcepack/assets/persona/textures/item/persona/static_cap/_icon.png') as Uint8Array;
    const img = decodePng(png);
    expect([img.width, img.height]).toEqual([64, 64]);
    // transparent background, opaque model pixels
    expect(img.data[3]).toBe(0);
    let opaque = 0;
    for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 200) opaque++;
    expect(opaque).toBeGreaterThan(300);
    expect(JSON.parse(pic.files.get('resourcepack/assets/persona/models/item/persona/static_cap_icon.json') as string)).toEqual({ parent: 'minecraft:item/generated', textures: { layer0: 'persona:item/persona/static_cap/_icon' } });
    const def = JSON.parse(pic.files.get('resourcepack/assets/persona/items/persona/test_hat.json') as string);
    expect(def.model).toMatchObject({ type: 'minecraft:select', property: 'minecraft:display_context', cases: [{ when: ['gui'], model: { model: 'persona:item/persona/test_hat_icon' } }], fallback: { model: 'persona:item/persona/test_hat' } });

    for (const plugin of Object.keys(PLUGINS) as PluginId[]) {
      const plain = await buildPackage(cosmetics, { ...target(plugin), flatIcon: false });
      expect(plain.validation.issues.filter((i) => i.level === 'error'), plugin).toEqual([]);
      expect([...plain.files.keys()].filter((f) => f.includes('_icon') && !f.startsWith('_persona_studio/'))).toEqual([]);
    }
    const ia = yaml.load((await buildPackage(cosmetics, { ...target('itemsadder'), flatIcon: false })).files.get('ItemsAdder/contents/persona/configs/persona_cosmetics.yml') as string) as any;
    expect(ia.items.static_cap).toMatchObject({ resource: { generate: false, model_path: 'item/persona/static_cap', material: 'PAPER' }, behaviours: { hat: true } });
  });

  it('emote file has the ItemsAdder structure', async () => {
    const { cosmetics } = await inspectUpload(await syntheticBundle(), 'bundle.zip');
    const pkg = await buildPackage(cosmetics, target('itemsadder'));
    const doc = JSON.parse(pkg.files.get('ItemsAdder/contents/persona/resourcepack/assets/persona/models/entity/persona_emotes/.player_animations') as string);
    expect(doc.rotationMode).toBe('precise');
    expect(doc.bones).toHaveLength(9);
    const a = doc.animations[0];
    expect(a).toMatchObject({ name: 'wave', loopMode: 'once', length: 1 });
    expect(a.bones.parm_right_4.keyframes).toHaveLength(21);
    // arm raised mid-way: rotation differs from rest
    expect(Math.abs(a.bones.parm_right_4.keyframes[10].rot[2])).toBeGreaterThan(60);
    // hip lean is folded into pbody_2
    expect(Math.abs(a.bones.pbody_2.keyframes[10].rot[0])).toBeCloseTo(10, 0);
  });

  it('bbmodel is a Blockbench 5 project with embedded textures', async () => {
    const [hat] = (await inspectUpload(await syntheticHat(), 'Test Hat (persona).zip')).cosmetics;
    const bb = JSON.parse(buildBbmodel(hat));
    expect(bb.meta).toMatchObject({ format_version: '5.0', model_format: 'free', box_uv: false });
    expect(bb.elements).toHaveLength(24);
    expect(bb.textures[0].source.startsWith('data:image/png;base64,')).toBe(true);
    expect(bb.textures[0]).toMatchObject({ uv_width: 16, uv_height: 16, height: 64 });
    expect(iconFor(hat, { size: 32 }).length).toBeGreaterThan(100);
    expect(renderOnPlayer(hat, { size: 32 }).length).toBeGreaterThan(100);
  });

  describe.skipIf(!findBundle())('real bundle', () => {
    it('accounts for all 53 ZIPs', async () => {
      const all = await loadBundle();
      expect(all).toHaveLength(53);
      const by = (k: string) => all.filter((c) => c.content === k).length;
      expect([by('geometry'), by('texture_only'), by('animation_only')]).toEqual([45, 5, 3]);
      expect(new Set(all.map((c) => c.id)).size).toBe(53);
      expect(all.flatMap((c) => c.diagnostics).filter((d) => d.level === 'error')).toEqual([]);
      const cat = Object.fromEntries(all.map((c) => [c.id, c.classification.category]));
      expect(cat).toMatchObject({ cauldron_hat: 'head', rgb_wings: 'back', dark_boots: 'feet', villager_mask: 'face', avatar_state: 'emote', cosmic_pants: 'legs', tombstone_accessory: 'back' });
    });
    for (const plugin of Object.keys(PLUGINS) as PluginId[]) {
      it(`${plugin}: all Minecraft targets validate with 0 errors`, async () => {
        const all = await loadBundle();
        for (const mc of ['1.21.4', '1.21.6', '1.21.11']) {
          const pkg = await buildPackage(all, { ...target(plugin, mc), skipProjects: mc !== '1.21.4' });
          expect(pkg.validation.issues.filter((i) => i.level === 'error'), `${plugin} ${mc}`).toEqual([]);
          // Full-body suits export as several wearable items, so the report covers >= the 53 source ZIPs.
          const ids = pkg.export.reports.map((r) => r.id);
          for (const c of all) expect(ids).toContain(c.id);
          const n = (s: string) => pkg.export.reports.filter((r) => r.status === s).length;
          expect(n('failed')).toBe(0);
          expect(n('wearable') + n('wearable_with_dependency')).toBeGreaterThanOrEqual(38);
          expect(n('emote')).toBe(plugin === 'itemsadder' ? 3 : 0);
        }
      }, 120_000);
    }
  });
});

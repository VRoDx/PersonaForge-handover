import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { inspectUpload, writeZip, type PersonaCosmetic } from '../src/index.js';

/** The real 53-persona bundle is user-supplied content and is not committed; tests using it skip when it is absent. */
export function findBundle(): string | undefined {
  const candidates = [process.env.PERSONA_BUNDLE, resolve(__dirname, 'fixtures/cosmetics.zip')];
  const att = resolve(__dirname, '../../../.hoplite/attachments');
  if (existsSync(att)) for (const d of readdirSync(att)) candidates.push(join(att, d, 'cosmetics.zip'));
  return candidates.find((c): c is string => !!c && existsSync(c));
}

let cache: Promise<PersonaCosmetic[]> | undefined;
export function loadBundle(): Promise<PersonaCosmetic[]> {
  const f = findBundle()!;
  cache ??= inspectUpload(new Uint8Array(readFileSync(f)), f).then((r) => r.cosmetics);
  return cache;
}

export function solidPng(w: number, h: number, paint?: (x: number, y: number) => [number, number, number, number]): Uint8Array {
  const png = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = paint ? paint(x, y) : [200, 60, 60, 255];
    png.data.set(c, (y * w + x) * 4);
  }
  return new Uint8Array(PNG.sync.write(png));
}

const face = (u: number, v: number, w: number, h: number) => ({ uv: [u, v], uv_size: [w, h] });
const cubeUv = () => ({ north: face(0, 0, 4, 4), east: face(4, 0, 4, 4), south: face(8, 0, 4, 4), west: face(12, 0, 4, 4), up: face(0, 4, 4, 4), down: face(4, 8, 4, -4) });

/** A small synthetic persona ZIP: a hat with rotated cubes, an animated 16x16 x4 texture. */
export async function syntheticHat(name = 'Test Hat', extraCubes: unknown[] = []): Promise<Uint8Array> {
  const geo = (size: string, lift: number) => ({
    bones: [{
      name: 'helmet', parent: 'head', cubes: [
        { origin: [-4, 32 + lift, -4], size: [8, 2, 8], uv: cubeUv() },
        { origin: [-1, 34 + lift, -1], size: [2, 4, 2], pivot: [0, 34 + lift, 0], rotation: [0, 45, 0], uv: cubeUv() },
        { origin: [3, 33 + lift, -1], size: [3, 1, 2], pivot: [3, 33 + lift, 0], rotation: [0, 0, 22.5], inflate: 0.25, uv: cubeUv() },
        { origin: [-6, 33 + lift, 0], size: [3, 3, 0], pivot: [-4, 33 + lift, 0], rotation: [90, 0, 0], uv: cubeUv() },
        { origin: [-2, 36 + lift, -2], size: [4, 1, 4], pivot: [0, 36 + lift, 0], rotation: [0, 0, 30], uv: cubeUv() },
        { origin: [-1, 38 + lift, -1], size: [2, 2, 2], pivot: [0, 38 + lift, 0], rotation: [20, 30, 40], uv: cubeUv() },
        ...extraCubes,
      ],
    }],
    _size: size,
  });
  const files = new Map<string, Uint8Array | string>();
  files.set('test.hat.meta.json', JSON.stringify({
    piece_id: '00000000-0000-0000-0000-000000000001', piece_name: 'test.hat', piece_type: 'persona_head',
    geometry_sources: ['medium', 'tall', 'small', 'smaller'].map((s) => ({ body_size: s, geometry: `geometry.test.hat.${s}`, texture: 'hat.png', animated: true, frames: 4 })),
  }));
  files.set('test.hat.geometry.json', `\ufeff// exported\n${JSON.stringify({ format_version: '1.8.0', 'geometry.test.hat.medium': geo('medium', 0), 'geometry.test.hat.tall': geo('tall', 2), 'geometry.test.hat.small': geo('small', -2), 'geometry.test.hat.smaller': geo('smaller', -4) })}`);
  files.set('hat.png', solidPng(16, 64, (x, y) => [(x * 16) % 256, (y * 4) % 256, ((x + y) * 8) % 256, 255]));
  files.set('manifest.json', '{"format_version":1}');
  files.set('texts/en_US.lang', `persona.test.hat.title=${name}\n`);
  return writeZip(files);
}

export async function syntheticEmote(): Promise<Uint8Array> {
  const files = new Map<string, Uint8Array | string>();
  files.set('wave.meta.json', JSON.stringify({ piece_id: 'e', piece_name: 'wave', piece_type: 'persona_emote', animation_sources: [{ name: 'animation.wave', animationFile: 'wave.animation.json' }] }));
  files.set('wave.animation.json', JSON.stringify({
    format_version: '1.8.0',
    animations: { 'animation.wave': { animation_length: 1, bones: {
      rightArm: { rotation: { '0.0': [0, 0, 0], '0.5': [0, 0, 120], '1.0': [0, 0, 0] } },
      root: { position: { '0.0': [0, 0, 0], '0.5': [0, '2+math.sin(q.anim_time*360)', 0], '1.0': [0, 0, 0] } },
      hip: { rotation: [10, 0, 0] },
    } } },
  }));
  return writeZip(files);
}

/** A low-authored persona wing: waist height, hugging the torso, with a 4-frame animated texture. */
export async function syntheticWing(name = 'Test Wings'): Promise<Uint8Array> {
  const geo = (lift: number) => ({
    bones: [{
      name: 'body', parent: 'root', cubes: [
        { origin: [-12, 10 + lift, 2], size: [8, 8, 1], uv: cubeUv() },
        { origin: [4, 10 + lift, 2], size: [8, 8, 1], uv: cubeUv() },
        { origin: [-3, 14 + lift, 2], size: [6, 3, 1], rotation: [0, 0, 12], pivot: [0, 15 + lift, 2], uv: cubeUv() },
      ],
    }],
    _size: 'medium',
  });
  const files = new Map<string, Uint8Array | string>();
  files.set('test.wings.meta.json', JSON.stringify({
    piece_id: '00000000-0000-0000-0000-000000000002', piece_name: 'test.wings', piece_type: 'persona_back',
    geometry_sources: ['medium', 'tall', 'small', 'smaller'].map((s) => ({ body_size: s, geometry: `geometry.test.wings.${s}`, texture: 'wings.png', animated: true, frames: 4 })),
  }));
  files.set('test.wings.geometry.json', `\ufeff// exported\n${JSON.stringify({ format_version: '1.8.0', 'geometry.test.wings.medium': geo(0), 'geometry.test.wings.tall': geo(2), 'geometry.test.wings.small': geo(-2), 'geometry.test.wings.smaller': geo(-4) })}`);
  files.set('wings.png', solidPng(16, 64, (x, y) => [(x * 16) % 256, (y * 4) % 256, ((x + y) * 8) % 256, 255]));
  files.set('manifest.json', '{"format_version":1}');
  files.set('texts/en_US.lang', `persona.test.wings.title=${name}\n`);
  return writeZip(files);
}

/** A texture-only persona top: a 64x64 skin layer (body + arms painted, 2 animation frames). */
export async function syntheticShirt(name = 'Test Shirt'): Promise<Uint8Array> {
  const files = new Map<string, Uint8Array | string>();
  files.set('test.shirt.meta.json', JSON.stringify({
    piece_id: '00000000-0000-0000-0000-000000000004', piece_name: 'test.shirt', piece_type: 'persona_top',
    texture_sources: [{ texture: 'shirt.png', animated: true, frames: 2 }],
  }));
  // skin-layout sheet, 2 frames stacked vertically; body box and both arm boxes painted opaque
  files.set('shirt.png', solidPng(64, 128, (x, y) => {
    const fy = y % 64;
    const inBody = x >= 20 && x < 36 && fy >= 20 && fy < 32;
    const inArmR = x >= 44 && x < 52 && fy >= 20 && fy < 32;
    const inArmL = x >= 36 && x < 44 && fy >= 52 && fy < 64;
    return inBody || inArmR || inArmL ? [60, 120, (x * 4) % 256, 255] : [0, 0, 0, 0];
  }));
  files.set('manifest.json', '{"format_version":1}');
  files.set('texts/en_US.lang', `persona.test.shirt.title=${name}\n`);
  return writeZip(files);
}

/** Synthetic persona trousers: cubes hanging off the leg bones with an animated texture. */
export async function syntheticPants(name = 'Test Pants'): Promise<Uint8Array> {
  const geo = {
    bones: [
      { name: 'rightSock', parent: 'rightLeg', cubes: [{ origin: [-0.1, 2, -2.2], size: [4, 4, 4.4], uv: cubeUv() }] },
      { name: 'leftSock', parent: 'leftLeg', cubes: [{ origin: [-3.9, 2, -2.2], size: [4, 4, 4.4], uv: cubeUv() }] },
    ],
    _size: 'medium',
  };
  const files = new Map<string, Uint8Array | string>();
  files.set('test.pants.meta.json', JSON.stringify({
    piece_id: '00000000-0000-0000-0000-000000000003', piece_name: 'test.pants', piece_type: 'persona_bottom',
    geometry_sources: [{ body_size: 'medium', geometry: 'geometry.test.pants.medium', texture: 'pants.png', animated: true, frames: 2 }],
  }));
  files.set('test.pants.geometry.json', `\ufeff// exported\n${JSON.stringify({ format_version: '1.8.0', 'geometry.test.pants.medium': geo })}`);
  files.set('pants.png', solidPng(16, 32, (x, y) => [(x * 12) % 256, (y * 8) % 256, 200, 255]));
  files.set('manifest.json', '{"format_version":1}');
  files.set('texts/en_US.lang', `persona.test.pants.title=${name}\n`);
  return writeZip(files);
}

export async function syntheticBundle(): Promise<Uint8Array> {
  const files = new Map<string, Uint8Array | string>();
  files.set('Test Hat (persona).zip', await syntheticHat());
  files.set('Static Cap (persona).zip', await syntheticStaticHat());
  files.set('Wave (persona).zip', await syntheticEmote());
  return writeZip(files);
}

/** A single-frame (non-animated) hat: exercises the rendered-picture icon path. */
export async function syntheticStaticHat(name = 'Static Cap'): Promise<Uint8Array> {
  const geo = {
    bones: [{ name: 'helmet', parent: 'head', cubes: [{ origin: [-4, 32, -4], size: [8, 2, 8], uv: cubeUv() }] }],
    _size: 'medium',
  };
  const files = new Map<string, Uint8Array | string>();
  files.set('static.cap.meta.json', JSON.stringify({
    piece_id: '00000000-0000-0000-0000-000000000005', piece_name: 'static.cap', piece_type: 'persona_head',
    geometry_sources: [{ body_size: 'medium', geometry: 'geometry.static.cap.medium', texture: 'cap.png' }],
  }));
  files.set('static.cap.geometry.json', JSON.stringify({ format_version: '1.8.0', 'geometry.static.cap.medium': geo }));
  files.set('cap.png', solidPng(16, 16, (x, y) => [(x * 15) % 256, (y * 15) % 256, 90, 255]));
  files.set('manifest.json', '{"format_version":1}');
  files.set('texts/en_US.lang', `persona.static.cap.title=${name}\n`);
  return writeZip(files);
}

/**
 * A synthetic Java resource pack (the ItemsAdder-style layout "made from scratch" cosmetics ship in):
 * wings worn via display.head behind the torso, a necklace at the neck, and a held sword — with an
 * animated texture (4 frames), a non-square mcmeta grid texture, and display names from an IA config.
 */
export async function syntheticJavaPack(): Promise<Uint8Array> {
  const files = new Map<string, Uint8Array | string>();
  const faces = (u: number, v: number, w: number, h: number, tex = '#0') => ({ uv: [u, v, u + w, v + h], texture: tex });
  files.set('assets/mypack/models/item/mypack/wings.json', JSON.stringify({
    credit: 'by someone',
    texture_size: [16, 16],
    textures: { '0': 'mypack:wings', particle: 'mypack:wings' },
    elements: [
      { name: 'left_wing', from: [-16, 8, 6], to: [0, 24, 8], rotation: { angle: 22.5, axis: 'z', origin: [0, 16, 7] }, faces: { north: faces(0, 0, 16, 16), south: faces(0, 0, 16, 16) } },
      { name: 'right_wing', from: [0, 8, 6], to: [16, 24, 8], rotation: { angle: -22.5, axis: 'z', origin: [0, 16, 7] }, faces: { north: faces(0, 0, 16, 16), south: faces(0, 0, 16, 16) } },
    ],
    display: { head: { translation: [0, -13.5, 6.25], scale: 1.73047 } },
    gui_light: 'front',
  }));
  files.set('assets/mypack/models/item/mypack/necklace.json', JSON.stringify({
    textures: { '0': 'mypack:necklace' },
    elements: [
      { name: 'chain', from: [-3, 8, 8], to: [3, 14, 8.5], faces: { north: faces(0, 0, 6, 6), south: faces(6, 0, 12, 6) } },
      { name: 'gem', from: [-1.5, 8, 8.5], to: [1.5, 11, 10], faces: { north: faces(0, 0, 3, 3), south: faces(3, 0, 6, 3), east: faces(6, 0, 8.5, 3), west: faces(8.5, 0, 11, 3), up: faces(0, 3, 3, 5.5), down: faces(3, 3, 6, 5.5) } },
    ],
    display: { head: { translation: [0, -14, -5] } },
  }));
  files.set('assets/mypack/models/item/mypack/sword.json', JSON.stringify({
    textures: { '0': 'mypack:sword' },
    elements: [
      { name: 'blade', from: [7.5, 6, 7.5], to: [8.5, 20, 8.5], faces: { north: faces(0, 0, 1, 14), south: faces(1, 0, 2, 14), east: faces(2, 0, 3, 14), west: faces(3, 0, 4, 14) } },
      { name: 'hilt', from: [7.2, 4, 7.2], to: [8.8, 6.5, 8.8], faces: { north: faces(4, 0, 6, 3), south: faces(6, 0, 8, 3) } },
    ],
  }));
  files.set('assets/mypack/textures/wings.png', solidPng(16, 64, (x, y) => [x * 16 % 256, y * 4 % 256, 90, 255]));
  files.set('assets/mypack/textures/wings.png.mcmeta', JSON.stringify({ animation: { frametime: 5, interpolate: false } }));
  files.set('assets/mypack/textures/necklace.png', solidPng(16, 16));
  files.set('assets/mypack/textures/sword.png', solidPng(16, 16));
  // A non-square mcmeta grid (3 columns x 2 rows of 8x12 frames) exercised through width/height.
  files.set('assets/mypack/models/item/mypack/cape.json', JSON.stringify({
    textures: { '0': 'mypack:cape_grid' },
    elements: [{ from: [-4, 8, 7], to: [4, 22, 8], faces: { north: faces(0, 0, 8, 14), south: faces(8, 0, 16, 14) } }],
    display: { head: { translation: [0, -12, 4] } },
  }));
  files.set('assets/mypack/textures/cape_grid.png', solidPng(24, 24, (x, y) => [x * 10 % 256, y * 10 % 256, 40, 255]));
  files.set('assets/mypack/textures/cape_grid.png.mcmeta', JSON.stringify({ animation: { frametime: 3, width: 8, height: 12 } }));
  files.set('contents/mypack/configs/mypack_items.yml', yamlText({
    info: { namespace: 'mypack' },
    items: {
      mypack_wings: { display_name: '<white>Nexus Test Wings', resource: { material: 'PAPER', generate: false, model_path: 'item/mypack/wings' } },
      mypack_necklace: { display_name: 'Test Necklace', resource: { material: 'PAPER', generate: false, model_path: 'item/mypack/necklace' } },
      mypack_sword: { display_name: 'Test Sword', resource: { material: 'PAPER', generate: false, model_path: 'item/mypack/sword' } },
    },
  }));
  return writeZip(files);
}

const yamlText = (v: unknown) => `# generated\n${JSON.stringify(v)}`;


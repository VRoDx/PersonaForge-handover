import { createHash } from 'node:crypto';
import type { FaceName, IrAnimation, IrCube, IrModel, IrTexture, PersonaCosmetic, Vec3 } from '../ir/types.js';
import { FACE_NAMES } from '../ir/types.js';
import { PERSONA_RIG } from '../animation/rig.js';
import { mannequinBoxes } from '../render/mannequin.js';
import { SKELETON } from '../source/bedrockGeometry.js';
import type { JavaModel } from './javaModel.js';

/** Deterministic UUID so that re-exports of the same source are byte-identical. */
function uuid(seed: string): string {
  const h = createHash('sha1').update(seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function textureEntry(t: IrTexture, index: number, seed: string, frameTime: number, extra: Record<string, unknown> = {}) {
  return {
    path: '', name: `${t.id}.png`, folder: '', namespace: '', id: String(index), group: '',
    width: t.width, height: t.height, uv_width: t.frameWidth, uv_height: t.frameHeight,
    particle: index === 0, use_as_default: false, layers_enabled: false, sync_to_project: '',
    render_mode: 'default', render_sides: 'auto', pbr_channel: 'color',
    frame_time: frameTime, frame_order_type: 'loop', frame_order: '', frame_interpolate: false,
    visible: true, internal: true, saved: false, uuid: uuid(`${seed}/texture/${t.id}`),
    source: `data:image/png;base64,${Buffer.from(t.png).toString('base64')}`,
    ...extra,
  };
}

interface Group { name: string; uuid: string; origin: Vec3; rotation: Vec3; color: number; export: boolean; visibility: boolean; isOpen: boolean; children: string[] }
type OutlinerNode = string | { uuid: string; isOpen: boolean; children: OutlinerNode[] };

const META = { format_version: '5.0', box_uv: false } as const;
const emptyFace = () => ({ uv: [0, 0, 0, 0], texture: null as number | null });

function cubeElement(c: IrCube, seed: string, texIndex: Map<string, number>, color: number) {
  const faces: Record<string, unknown> = {};
  for (const f of FACE_NAMES) {
    const face = c.faces[f];
    const idx = face ? texIndex.get(face.texture) : undefined;
    faces[f] = face && idx !== undefined ? { uv: face.uv, texture: idx, ...(face.rotation ? { rotation: face.rotation } : {}) } : emptyFace();
  }
  return {
    name: c.name, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true,
    from: c.from, to: c.to, autouv: 0, color, inflate: c.inflate, origin: c.origin,
    ...(c.rotation.some((v) => v !== 0) ? { rotation: c.rotation } : {}),
    faces, type: 'cube', uuid: uuid(`${seed}/cube/${c.id}`),
  };
}

function animationEntry(a: IrAnimation, seed: string, groupUuid: (bone: string) => string | undefined) {
  const animators: Record<string, unknown> = {};
  for (const tr of a.tracks) {
    const gid = groupUuid(tr.bone);
    if (!gid) continue;
    const keyframes: unknown[] = [];
    for (const ch of ['rotation', 'position', 'scale'] as const) {
      tr[ch].forEach((k, i) => {
        const pt = (v: Vec3, src?: (string | null)[]) => ({ x: src?.[0] ?? v[0], y: src?.[1] ?? v[1], z: src?.[2] ?? v[2] });
        const discontinuous = k.pre.some((v, j) => v !== k.post[j]);
        // Molang is kept as text; Blockbench 5 stores values in its own axes, so Bedrock-signed expressions are wrapped.
        const wrap = (src: (string | null)[] | undefined, sign: Vec3 | undefined) => src?.map((s, j) => (s === null ? null : sign && sign[j] < 0 ? `-(${s})` : s));
        const pre = pt(k.pre, wrap(k.molang?.pre, k.molang?.sign)), post = pt(k.post, wrap(k.molang?.post, k.molang?.sign));
        keyframes.push({
          channel: ch, data_points: discontinuous ? [pre, post] : [post], uuid: uuid(`${seed}/kf/${a.name}/${tr.bone}/${ch}/${i}`),
          time: k.time, color: -1, interpolation: k.interpolation === 'bezier' ? 'linear' : k.interpolation,
        });
      });
    }
    animators[gid] = { name: tr.bone, type: 'bone', keyframes };
  }
  return {
    uuid: uuid(`${seed}/anim/${a.name}`), name: a.name, loop: a.loop === true ? 'loop' : a.loop === 'hold_on_last_frame' ? 'hold' : 'once',
    override: a.overridePrevious, length: a.length, snapping: 24, selected: false, saved: false, path: '',
    anim_time_update: '', blend_weight: '', start_delay: '', loop_delay: '', animators,
  };
}

/**
 * Editable Blockbench project (format 5.0, Generic Model) of the cosmetic in player space: the persona
 * skeleton as groups, source bones below them, all body-size variants as top-level folders, textures embedded.
 * Emotes get the player rig with placeholder limbs and the animation.
 */
export function buildBbmodel(cos: PersonaCosmetic, frameTime = 2): string {
  const seed = `${cos.sourceSha256}/${cos.id}`;
  const texIndex = new Map(cos.textures.map((t, i) => [t.id, i]));
  const elements: unknown[] = [];
  const groups: Group[] = [];
  const outliner: OutlinerNode[] = [];
  const mkGroup = (key: string, name: string, origin: Vec3, color: number, rotation: Vec3 = [0, 0, 0], open = true): Group => {
    const g: Group = { name, uuid: uuid(`${seed}/group/${key}`), origin, rotation, color, export: true, visibility: true, isOpen: open, children: [] };
    groups.push(g);
    return g;
  };
  const nodes = new Map<string, { uuid: string; isOpen: boolean; children: OutlinerNode[] }>();
  const node = (g: Group) => { const n = { uuid: g.uuid, isOpen: g.isOpen, children: [] as OutlinerNode[] }; nodes.set(g.uuid, n); return n; };

  const animBoneGroups = new Map<string, string>();
  if (cos.models.length) {
    const multi = cos.models.length > 1;
    cos.models.forEach((m: IrModel, mi) => {
      const primary = m.identifier === cos.primaryModelId;
      let parentChildren = outliner;
      if (multi) {
        const label = [m.bodySize, m.armSize].filter(Boolean).join('_') || m.identifier.replace(/^geometry\./, '');
        const vg = mkGroup(`variant/${m.identifier}`, primary ? `${label} (primary)` : label, [0, 0, 0], mi % 8, [0, 0, 0], primary);
        vg.visibility = primary;
        const vn = node(vg);
        outliner.push(vn);
        parentChildren = vn.children;
      }
      // skeleton groups actually used by this variant
      const skGroups = new Map<string, { g: Group; n: { children: OutlinerNode[] } }>();
      const skeleton = (name: string) => {
        let e = skGroups.get(name);
        if (!e) {
          const g = mkGroup(`sk/${m.identifier}/${name}`, name, SKELETON[name]?.pivot ?? [0, 0, 0], 7);
          g.visibility = primary || !multi;
          const n = node(g);
          parentChildren.push(n);
          e = { g, n };
          skGroups.set(name, e);
        }
        return e;
      };
      const boneNodes = new Map<string, { g: Group; n: { children: OutlinerNode[] } }>();
      for (const b of m.bones) {
        const g = mkGroup(`bone/${m.identifier}/${b.id}`, b.provenance === 'reconstructed' ? `${b.name} (reconstructed)` : b.name, b.pivot, b.provenance === 'reconstructed' ? 4 : 2, b.rotation);
        g.visibility = primary || !multi;
        boneNodes.set(b.name, { g, n: node(g) });
        // Animations that target the cosmetic's own bones (synthesised ambient loops, package
        // animations) bind to these groups — non-primary variants share the animation through name.
        if (primary || cos.models.length === 1) animBoneGroups.set(b.name, g.uuid);
      }
      for (const b of m.bones) {
        const me = boneNodes.get(b.name)!;
        const parent = b.parent && boneNodes.get(b.parent) && b.parent !== b.name ? boneNodes.get(b.parent)! : b.parent && SKELETON[b.parent] ? skeleton(b.parent) : b.skeletonParent && b.skeletonParent !== b.name ? skeleton(b.skeletonParent) : null;
        (parent ? parent.n.children : parentChildren).push(me.n as OutlinerNode);
        for (const c of b.cubes) {
          const el = cubeElement(c, `${seed}/${m.identifier}`, texIndex, b.provenance === 'reconstructed' ? 4 : 2);
          (el as { visibility?: boolean }).visibility = primary || !multi;
          elements.push(el);
          me.n.children.push(el.uuid);
        }
      }
    });
  }
  if (cos.animations.length) {
    // Player rig with placeholder limbs so that the emote can be previewed and edited.
    const rigNodes = new Map<string, { children: OutlinerNode[] }>();
    for (const b of PERSONA_RIG) {
      const g = mkGroup(`rig/${b.name}`, b.name, b.pivot, 1);
      const n = node(g);
      animBoneGroups.set(b.name, g.uuid);
      for (const al of b.aliases ?? []) animBoneGroups.set(al, g.uuid);
      (b.parent ? rigNodes.get(b.parent)!.children : outliner).push(n);
      rigNodes.set(b.name, n);
    }
    for (const box of mannequinBoxes(false)) {
      const id = uuid(`${seed}/rigcube/${box.bone}`);
      const faces: Record<string, unknown> = {};
      // texture: false = untextured but visible (null would mean the face does not exist)
      for (const f of FACE_NAMES as FaceName[]) faces[f] = { uv: [0, 0, 4, 4], texture: false };
      elements.push({ name: box.bone, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true, from: box.from, to: box.to, autouv: 0, color: 1, origin: SKELETON[box.bone]?.pivot ?? [0, 0, 0], faces, type: 'cube', uuid: id });
      rigNodes.get(box.bone)!.children.push(id);
    }
  }
  const first = cos.textures[0];
  const doc = {
    meta: { ...META, model_format: 'free' },
    name: cos.id, model_identifier: '', visible_box: [4, 3.5, 1.25], variable_placeholders: '', variable_placeholder_buttons: [],
    timeline_setups: [], unhandled_root_fields: {},
    resolution: { width: first?.frameWidth ?? 64, height: first?.frameHeight ?? 64 },
    elements, groups: groups.map(({ isOpen, children, ...g }) => { void isOpen; void children; return g; }), outliner,
    textures: cos.textures.map((t, i) => textureEntry(t, i, seed, t.sourceFrameTime ?? frameTime)),
    animations: cos.animations.map((a) => animationEntry(a, seed, (bone) => animBoneGroups.get(bone))),
    persona_studio: {
      source_zip: cos.sourceZip, source_sha256: cos.sourceSha256, piece_type: cos.metadata.pieceType, category: cos.classification.category,
      primary_variant: cos.primaryModelId ?? null, note: 'Player space: Y up, the player faces north (-Z), feet at Y=0, head 24..32.',
    },
  };
  return JSON.stringify(doc);
}

/** Blockbench "Java Block/Item" project of an exported model, with its display settings, for touch-ups before re-export. */
export function buildJavaBbmodel(id: string, model: JavaModel, textures: Array<{ key: string; texture: IrTexture; path: string }>, frameTime = 2): string {
  const seed = `java/${id}`;
  const index = new Map(textures.map((t, i) => [`#${t.key}`, i]));
  const elements = model.elements.map((e, i) => {
    const faces: Record<string, unknown> = {};
    for (const f of FACE_NAMES) {
      const face = e.faces[f];
      faces[f] = face ? { uv: face.uv, texture: index.get(face.texture) ?? null, ...(face.rotation ? { rotation: face.rotation } : {}) } : emptyFace();
    }
    let rotation: Vec3 | undefined, origin: Vec3 = [8, 8, 8];
    if (e.rotation) {
      origin = e.rotation.origin;
      rotation = 'axis' in e.rotation ? (e.rotation.axis === 'x' ? [e.rotation.angle, 0, 0] : e.rotation.axis === 'y' ? [0, e.rotation.angle, 0] : [0, 0, e.rotation.angle]) : [e.rotation.x, e.rotation.y, e.rotation.z];
    }
    return {
      name: e.name ?? `cube_${i}`, box_uv: false, rescale: false, locked: false, light_emission: 0, render_order: 'default', allow_mirror_modeling: true,
      from: e.from, to: e.to, autouv: 0, color: i % 8, origin, ...(rotation ? { rotation } : {}), faces, type: 'cube', uuid: uuid(`${seed}/el/${i}`),
    };
  });
  const display: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(model.display)) display[k] = { ...(v.rotation ? { rotation: v.rotation } : {}), ...(v.translation ? { translation: v.translation } : {}), ...(v.scale ? { scale: v.scale } : {}) };
  const doc = {
    meta: { ...META, model_format: 'java_block' },
    name: id, parent: '', ambientocclusion: true, front_gui_light: false, visible_box: [1, 1, 0], variable_placeholders: '', variable_placeholder_buttons: [],
    unhandled_root_fields: {}, resolution: { width: 16, height: 16 },
    elements, groups: [], outliner: elements.map((e) => e.uuid),
    textures: textures.map((t, i) => {
      const [ns, p] = t.path.split(':');
      const folder = p.slice(0, p.lastIndexOf('/'));
      return textureEntry(t.texture, i, seed, t.texture.sourceFrameTime ?? frameTime, { name: `${p.slice(p.lastIndexOf('/') + 1)}.png`, namespace: ns, folder, uv_width: 16, uv_height: 16 });
    }),
    display,
  };
  return JSON.stringify(doc);
}

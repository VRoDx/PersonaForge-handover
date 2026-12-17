import * as THREE from 'three';
import type { Detail, FaceName, IrBone, IrCube, IrModel, TextureInfo, Vec3 } from '../api/types';
import { FACE_NAMES } from '../api/types';

/** Face corners [TL, TR, BR, BL] as seen from outside, in IR space (matches the Java/Blockbench UV convention). */
export function faceCorners(f: FaceName, a: Vec3, b: Vec3): [Vec3, Vec3, Vec3, Vec3] {
  const [x0, y0, z0] = a;
  const [x1, y1, z1] = b;
  switch (f) {
    case 'north': return [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]];
    case 'south': return [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]];
    case 'east': return [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]];
    case 'west': return [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]];
    case 'up': return [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    case 'down': return [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]];
  }
}

const NORMALS: Record<FaceName, Vec3> = {
  north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0],
};

/** UV corner points [TL, TR, BR, BL] after applying the face rotation (clockwise, k*90deg). */
export function faceUvCorners(uv: [number, number, number, number], rotation = 0): [number, number][] {
  const [u1, v1, u2, v2] = uv;
  const base: [number, number][] = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]];
  const k = (((Math.round(rotation / 90) % 4) + 4) % 4);
  return [0, 1, 2, 3].map((i) => base[(i - k + 4) % 4]);
}

export const DEG = Math.PI / 180;

interface MatSet { textured: THREE.Material; plain: THREE.Material }

export interface BuiltCosmetic {
  root: THREE.Group;
  boneGroups: Map<string, { group: THREE.Group; bone: IrBone }>;
  cubeMeshes: Map<string, THREE.Mesh>;
  textures: Map<string, { tex: THREE.Texture; info: TextureInfo }>;
  setWireframe(v: boolean): void;
  setTextured(v: boolean): void;
  setFrame(frame: number): void;
  setSelected(cubeId: string | null): void;
  dispose(): void;
}

const loader = new THREE.TextureLoader();

function loadTexture(info: TextureInfo, onLoad: () => void): THREE.Texture {
  const tex = loader.load(info.url, onLoad);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function cubeGeometry(cube: IrCube, info: Map<string, TextureInfo>, texIds: string[]): THREE.BufferGeometry {
  const inf = cube.inflate || 0;
  const a: Vec3 = [cube.from[0] - inf, cube.from[1] - inf, cube.from[2] - inf];
  const b: Vec3 = [cube.to[0] + inf, cube.to[1] + inf, cube.to[2] + inf];
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const geo = new THREE.BufferGeometry();
  let vertex = 0;
  for (const f of FACE_NAMES) {
    const face = cube.faces[f];
    if (!face) continue;
    const tinfo = info.get(face.texture);
    const W = tinfo?.width ?? 1;
    const H = tinfo?.height ?? 1;
    const corners = faceCorners(f, a, b);
    const uvc = faceUvCorners(face.uv, face.rotation ?? 0);
    for (let i = 0; i < 4; i++) {
      const c = corners[i];
      pos.push(c[0] - cube.origin[0], c[1] - cube.origin[1], c[2] - cube.origin[2]);
      nor.push(...NORMALS[f]);
      uvs.push(uvc[i][0] / W, 1 - uvc[i][1] / H);
    }
    const start = idx.length;
    idx.push(vertex, vertex + 3, vertex + 2, vertex, vertex + 2, vertex + 1);
    const mi = Math.max(0, texIds.indexOf(face.texture));
    geo.addGroup(start, 6, mi);
    vertex += 4;
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  return geo;
}

/** Geometry + material graph for one IR model, in IR space (1 unit = 1 pixel). */
export function buildCosmetic(detail: Detail, model: IrModel, onTextureLoaded: () => void): BuiltCosmetic {
  const root = new THREE.Group();
  root.name = 'cosmetic';
  const infoMap = new Map(detail.textures.map((t) => [t.id, t]));
  const usedIds = [...new Set(model.bones.flatMap((b) => b.cubes.flatMap((c) => Object.values(c.faces).map((f) => f!.texture))))];
  if (!usedIds.length) usedIds.push(model.textureId);

  const textures = new Map<string, { tex: THREE.Texture; info: TextureInfo }>();
  const mats: MatSet[] = usedIds.map((id) => {
    const info = infoMap.get(id);
    let tex: THREE.Texture | null = null;
    if (info) { tex = loadTexture(info, onTextureLoaded); textures.set(id, { tex, info }); }
    const translucent = !!info?.hasTranslucency;
    const textured = new THREE.MeshLambertMaterial({
      map: tex, side: THREE.FrontSide, transparent: translucent, alphaTest: translucent ? 0.01 : 0.1,
      color: tex ? 0xffffff : 0xff00ff,
    });
    const plain = new THREE.MeshLambertMaterial({ color: 0xb4bccb, side: THREE.FrontSide });
    return { textured, plain };
  });

  const boneGroups: BuiltCosmetic['boneGroups'] = new Map();
  const cubeMeshes: BuiltCosmetic['cubeMeshes'] = new Map();
  const geos: THREE.BufferGeometry[] = [];
  let textured = true;
  let wireframe = false;
  let selected: { mesh: THREE.Mesh; outline: THREE.LineSegments } | null = null;

  const applyMats = () => {
    const arr = mats.map((m) => (textured ? m.textured : m.plain));
    for (const m of mats) { (m.textured as THREE.MeshLambertMaterial).wireframe = wireframe; (m.plain as THREE.MeshLambertMaterial).wireframe = wireframe; }
    for (const mesh of cubeMeshes.values()) mesh.material = arr;
  };

  for (const bone of model.bones) {
    const g = new THREE.Group();
    g.name = bone.name;
    boneGroups.set(bone.id, { group: g, bone });
    root.add(g);
    for (const cube of bone.cubes) {
      const geo = cubeGeometry(cube, infoMap, usedIds);
      geos.push(geo);
      const mesh = new THREE.Mesh(geo);
      mesh.position.set(...cube.origin);
      mesh.rotation.set(cube.rotation[0] * DEG, cube.rotation[1] * DEG, cube.rotation[2] * DEG, 'ZYX');
      mesh.userData = { cubeId: cube.id, boneId: bone.id, cube };
      cubeMeshes.set(cube.id, mesh);
      g.add(mesh);
    }
  }
  applyMats();

  const outlineMat = new THREE.LineBasicMaterial({ color: 0xffd23f, depthTest: false });

  return {
    root, boneGroups, cubeMeshes, textures,
    setWireframe(v) { wireframe = v; applyMats(); },
    setTextured(v) { textured = v; applyMats(); },
    setFrame(frame) {
      for (const { tex, info } of textures.values()) {
        const f = ((frame % info.frameCount) + info.frameCount) % info.frameCount;
        const cols = Math.max(1, info.layout.columns || 1);
        const col = f % cols;
        const row = Math.floor(f / cols);
        tex.offset.set((col * info.frameWidth) / info.width, -(row * info.frameHeight) / info.height);
      }
    },
    setSelected(cubeId) {
      if (selected) { selected.mesh.remove(selected.outline); selected.outline.geometry.dispose(); selected = null; }
      const mesh = cubeId ? cubeMeshes.get(cubeId) : undefined;
      if (!mesh) return;
      const c = mesh.userData.cube as IrCube;
      const inf = c.inflate || 0;
      const size = [0, 1, 2].map((i) => c.to[i] - c.from[i] + 2 * inf);
      const box = new THREE.BoxGeometry(size[0], size[1], size[2]);
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), outlineMat);
      box.dispose();
      outline.position.set(
        (c.from[0] + c.to[0]) / 2 - c.origin[0], (c.from[1] + c.to[1]) / 2 - c.origin[1], (c.from[2] + c.to[2]) / 2 - c.origin[2],
      );
      outline.renderOrder = 10;
      mesh.add(outline);
      selected = { mesh, outline };
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) { m.textured.dispose(); m.plain.dispose(); }
      for (const { tex } of textures.values()) tex.dispose();
      outlineMat.dispose();
    },
  };
}

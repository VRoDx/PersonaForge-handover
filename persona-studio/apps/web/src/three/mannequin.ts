import * as THREE from 'three';
import type { Vec3 } from '../api/types';

export interface Mannequin {
  root: THREE.Group;
  /** One group per persona skeleton bone; children are authored in rest (IR) space. */
  parts: Map<string, THREE.Group>;
  dispose(): void;
}

export const RIG_PIVOTS: Record<string, Vec3> = {
  head: [0, 24, 0], body: [0, 24, 0], rightArm: [5, 22, 0], leftArm: [-5, 22, 0],
  rightLeg: [1.9, 12, 0], leftLeg: [-1.9, 12, 0], hip: [0, 12, 0], root: [0, 0, 0],
  rightItem: [6, 15, 1], leftItem: [-6, 15, 1],
};

/** Neutral flat-colored Steve/Alex mannequin (no Mojang skin textures). */
export function buildMannequin(slim: boolean): Mannequin {
  const root = new THREE.Group();
  root.name = 'mannequin';
  const parts = new Map<string, THREE.Group>();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x0d1016, transparent: true, opacity: 0.55 });
  mats.push(edgeMat);

  const box = (name: string, from: Vec3, to: Vec3, color: number) => {
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    geos.push(geo);
    const mat = new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
    const edges = new THREE.EdgesGeometry(geo);
    geos.push(edges);
    mesh.add(new THREE.LineSegments(edges, edgeMat));
    g.add(mesh);
    g.name = name;
    root.add(g);
    parts.set(name, g);
    return g;
  };

  const head = box('head', [-4, 24, -4], [4, 32, 4], 0x8d97ab);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1d222c });
  mats.push(eyeMat);
  const eyeGeo = new THREE.BoxGeometry(2, 1, 0.2);
  geos.push(eyeGeo);
  for (const x of [-2, 2]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(x, 28, -4.1);
    head.add(eye);
  }
  box('body', [-4, 12, -2], [4, 24, 2], 0x7482a0);
  const aw = slim ? 3 : 4;
  box('rightArm', [4, 12, -2], [4 + aw, 24, 2], 0x8d97ab);
  box('leftArm', [-4 - aw, 12, -2], [-4, 24, 2], 0x8d97ab);
  box('rightLeg', [-0.1, 0, -2], [3.9, 12, 2], 0x5d6a86);
  box('leftLeg', [-3.9, 0, -2], [0.1, 12, 2], 0x5d6a86);

  return {
    root, parts,
    dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); },
  };
}

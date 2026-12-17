import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Detail, IrModel, Vec3 } from '../api/types';
import { buildCosmetic, DEG, type BuiltCosmetic } from './irMesh';
import { buildMannequin, type Mannequin } from './mannequin';

export type CameraPreset = 'front' | 'back' | 'left' | 'right' | 'third';

export interface Transform { offset: Vec3; rotation: Vec3; scale: number }

const PRESETS: Record<CameraPreset, { pos: Vec3; target: Vec3 }> = {
  front: { pos: [0, 22, -105], target: [0, 18, 0] },
  back: { pos: [0, 22, 105], target: [0, 18, 0] },
  left: { pos: [-105, 22, 0], target: [0, 18, 0] },
  right: { pos: [105, 22, 0], target: [0, 18, 0] },
  third: { pos: [30, 58, 95], target: [0, 24, 0] },
};
const PIVOT = new THREE.Vector3(0, 24, 0);

function axisSprite(text: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.font = 'bold 44px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 32, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  sp.scale.setScalar(0.5);
  return sp;
}

export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 2000);
  readonly controls: OrbitControls;
  private gizmoScene = new THREE.Scene();
  private gizmoCam = new THREE.PerspectiveCamera(40, 1, 0.1, 20);
  private cosmetic: BuiltCosmetic | null = null;
  private cosmeticHolder = new THREE.Group();
  private mannequin: Mannequin | null = null;
  private slim = false;
  private mannequinOn = true;
  private wireframe = false;
  private textured = true;
  private pose: Map<string, THREE.Matrix4> | null = null;
  private frame = 0;
  private selected: string | null = null;
  private hidden = new Set<string>();
  private dirty = true;
  private raf = 0;
  private ro: ResizeObserver;
  private disposed = false;
  onPick?: (cubeId: string | null) => void;
  /** Number of completed frame renders; handy for tests. */
  renders = 0;

  constructor(private el: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x0d0e1d, 1);
    this.renderer.autoClear = false;
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.dataset.testid = 'viewport-canvas';

    // Headlight keeps every face readable regardless of orbit angle.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f9c, 1.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(0.5, 0.8, 0.3);
    this.camera.add(key);
    this.scene.add(this.camera);

    const grid = new THREE.GridHelper(192, 12, 0x3a3f78, 0x1d2047);
    grid.position.y = -0.02;
    this.scene.add(grid);
    this.scene.add(this.cosmeticHolder);

    const axes = new THREE.AxesHelper(1);
    this.gizmoScene.add(axes);
    const lab: [string, string, Vec3][] = [['X', '#ff6b6b', [1.35, 0, 0]], ['Y', '#6bdc8b', [0, 1.35, 0]], ['Z', '#6ba7ff', [0, 0, 1.35]]];
    for (const [t, c, p] of lab) { const s = axisSprite(t, c); s.position.set(...p); this.gizmoScene.add(s); }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.screenSpacePanning = true;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => this.invalidate());
    this.setMannequin(true, false);
    this.preset('third');

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    this.bindPick();
    const loop = () => {
      if (this.disposed) return;
      if (this.dirty) { this.dirty = false; this.render(); }
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  invalidate() { this.dirty = true; }

  private resize() {
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private render() {
    const r = this.renderer;
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    r.setViewport(0, 0, w, h);
    r.setScissorTest(false);
    r.clear();
    r.render(this.scene, this.camera);
    const g = 84;
    r.setScissorTest(true);
    r.setViewport(8, 8, g, g);
    r.setScissor(8, 8, g, g);
    r.clearDepth();
    const dir = this.camera.position.clone().sub(this.controls.target).normalize().multiplyScalar(3.4);
    this.gizmoCam.position.copy(dir);
    this.gizmoCam.up.copy(this.camera.up);
    this.gizmoCam.lookAt(0, 0, 0);
    r.render(this.gizmoScene, this.gizmoCam);
    r.setScissorTest(false);
    this.renders++;
  }

  private bindPick() {
    const dom = this.renderer.domElement;
    let down: [number, number] | null = null;
    dom.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    dom.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || !this.cosmetic || !this.onPick) return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, this.camera);
      const meshes = [...this.cosmetic.cubeMeshes.values()].filter((m) => m.parent?.visible !== false);
      const hit = ray.intersectObjects(meshes, false)[0];
      this.onPick(hit ? (hit.object.userData.cubeId as string) : null);
    });
  }

  preset(p: CameraPreset) {
    const { pos, target } = PRESETS[p];
    this.camera.position.set(...pos);
    this.controls.target.set(...target);
    this.camera.up.set(0, 1, 0);
    this.controls.update();
    this.invalidate();
  }

  /** Fits the camera distance to the cosmetic's bounding box while keeping the current view direction. */
  frameCosmetic() {
    const box = new THREE.Box3();
    if (this.cosmetic) box.setFromObject(this.cosmetic.root);
    if (this.mannequinOn || box.isEmpty()) box.union(new THREE.Box3(new THREE.Vector3(-8, 0, -4), new THREE.Vector3(8, 32, 4)));
    const size = box.getSize(new THREE.Vector3()).length();
    const center = box.getCenter(new THREE.Vector3());
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const dist = Math.max(75, size * 1.9);
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.controls.update();
    this.invalidate();
  }

  setCosmetic(detail: Detail | null, model: IrModel | null) {
    if (this.cosmetic) {
      this.cosmeticHolder.remove(this.cosmetic.root);
      this.cosmetic.dispose();
      this.cosmetic = null;
    }
    if (detail && model) {
      this.cosmetic = buildCosmetic(detail, model, () => this.invalidate());
      this.cosmeticHolder.add(this.cosmetic.root);
      this.cosmetic.setWireframe(this.wireframe);
      this.cosmetic.setTextured(this.textured);
      this.cosmetic.setFrame(this.frame);
      this.cosmetic.setSelected(this.selected);
      this.applyHidden();
      this.applyPose();
    }
    this.invalidate();
  }

  setMannequin(on: boolean, slim: boolean) {
    this.mannequinOn = on;
    if (this.mannequin && this.slim !== slim) {
      this.scene.remove(this.mannequin.root);
      this.mannequin.dispose();
      this.mannequin = null;
    }
    this.slim = slim;
    if (!this.mannequin) {
      this.mannequin = buildMannequin(slim);
      this.scene.add(this.mannequin.root);
      this.applyPose();
    }
    this.mannequin.root.visible = on;
    this.invalidate();
  }

  setWireframe(v: boolean) { this.wireframe = v; this.cosmetic?.setWireframe(v); this.invalidate(); }
  setTextured(v: boolean) { this.textured = v; this.cosmetic?.setTextured(v); this.invalidate(); }
  setFrame(f: number) { this.frame = f; this.cosmetic?.setFrame(f); this.invalidate(); }
  setSelected(id: string | null) { this.selected = id; this.cosmetic?.setSelected(id); this.invalidate(); }

  setHidden(ids: Set<string>) { this.hidden = ids; this.applyHidden(); this.invalidate(); }
  private applyHidden() {
    if (!this.cosmetic) return;
    for (const [id, { group }] of this.cosmetic.boneGroups) group.visible = !this.hidden.has(id);
  }

  /** Applies the attachment transform like the Java converter: rotate (ZYX) and scale about the neck pivot, then translate. */
  setTransform(t: Transform) {
    const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(t.rotation[0] * DEG, t.rotation[1] * DEG, t.rotation[2] * DEG, 'ZYX'));
    const m = new THREE.Matrix4()
      .makeTranslation(t.offset[0], t.offset[1], t.offset[2])
      .multiply(new THREE.Matrix4().makeTranslation(PIVOT.x, PIVOT.y, PIVOT.z))
      .multiply(rot)
      .multiply(new THREE.Matrix4().makeScale(t.scale, t.scale, t.scale))
      .multiply(new THREE.Matrix4().makeTranslation(-PIVOT.x, -PIVOT.y, -PIVOT.z));
    this.cosmeticHolder.matrixAutoUpdate = false;
    this.cosmeticHolder.matrix.copy(m);
    this.cosmeticHolder.matrixWorldNeedsUpdate = true;
    this.invalidate();
  }

  /** Poses the mannequin (and cosmetic bones that follow a skeleton bone); null resets to the rest pose. */
  setPose(pose: Map<string, THREE.Matrix4> | null) { this.pose = pose; this.applyPose(); this.invalidate(); }
  private applyPose() {
    const id = new THREE.Matrix4();
    if (this.mannequin) {
      for (const [name, g] of this.mannequin.parts) {
        g.matrixAutoUpdate = false;
        g.matrix.copy(this.pose?.get(name) ?? id);
        g.matrixWorldNeedsUpdate = true;
      }
    }
    if (this.cosmetic) {
      for (const { group, bone } of this.cosmetic.boneGroups.values()) {
        const sp = bone.skeletonParent;
        group.matrixAutoUpdate = false;
        group.matrix.copy((sp && this.pose?.get(sp)) || id);
        group.matrixWorldNeedsUpdate = true;
      }
    }
  }

  snapshot(): string { this.render(); return this.renderer.domElement.toDataURL('image/png'); }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    this.setCosmetic(null, null);
    this.mannequin?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

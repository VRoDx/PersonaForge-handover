export type PluginId = 'itemsadder' | 'oraxen' | 'hmccosmetics' | 'nexo' | 'craftengine';
export type Evidence = 'jar_verified' | 'source_verified' | 'docs_only';
export type Vec3 = [number, number, number];
export type FaceName = 'north' | 'east' | 'south' | 'west' | 'up' | 'down';
export const FACE_NAMES: FaceName[] = ['north', 'east', 'south', 'west', 'up', 'down'];

export interface PluginProfile {
  id: PluginId; name: string; versions: string[]; minMc: string; evidence: Evidence; evidenceNotes: string;
}
export interface ProjectListItem { id: string; name: string; createdAt: string; updatedAt: string; cosmetics: number; exports: number }
export type Content = 'geometry' | 'texture_only' | 'animation_only' | 'empty';
export interface Summary {
  id: string; name: string; officialTitle?: string; pieceType: string; sourceZip: string; content: Content;
  category: string; confidence: number; models: number; textures: number; animations: number;
  animated: boolean; reconstructed: boolean; errors: number; warnings: number; iconUrl: string;
}
export interface Override { offset?: Vec3; rotation?: Vec3; scale?: number }
export interface ExportRecord {
  id: string; createdAt: string; plugin: PluginId; pluginVersion: string; mcVersion: string; namespace: string;
  cosmeticIds: string[]; status: 'queued' | 'running' | 'done' | 'failed'; progress: number; error?: string;
  summary?: { counts: Record<string, number>; validation: { ok: boolean; summary: string; errors: number; warnings: number } };
}
export interface Project {
  id: string; name: string; createdAt: string; updatedAt: string; sources: Record<string, unknown>;
  overrides: Record<string, Override>; exports: ExportRecord[]; history: { at: string; event: string }[]; cosmetics: Summary[];
}
export interface Diagnostic { level: 'info' | 'warning' | 'error'; code: string; message: string }
export interface IrFace { uv: [number, number, number, number]; texture: string; rotation?: number }
export interface IrCube {
  id: string; name: string; from: Vec3; to: Vec3; origin: Vec3; rotation: Vec3; inflate: number; mirror: boolean;
  faces: Partial<Record<FaceName, IrFace>>;
}
export interface IrBone {
  id: string; name: string; skeletonParent?: string | null; parent?: string | null; pivot: Vec3; rotation: Vec3;
  cubes: IrCube[]; children: string[]; provenance?: 'original' | 'reconstructed';
}
export interface IrModel {
  identifier: string; bodySize?: string | null; armSize?: string | null; textureWidth: number; textureHeight: number;
  bones: IrBone[]; textureId: string; provenance: 'original' | 'reconstructed';
}
export interface IrKeyframe { time: number; pre: Vec3; post: Vec3; interpolation: string; expressions?: string[] }
export interface IrTrack { bone: string; rotation: IrKeyframe[]; position: IrKeyframe[]; scale: IrKeyframe[] }
export interface IrAnimation {
  name: string; length: number; loop: boolean | 'hold_on_last_frame'; overridePrevious: boolean;
  tracks: IrTrack[]; convention: string; warnings: string[];
}
export interface TextureInfo {
  id: string; sourceFile: string; width: number; height: number; frameWidth: number; frameHeight: number; frameCount: number;
  layout: { kind: string; columns: number; rows: number; declaredFrames?: number; source: string; notes: string[] };
  hasTransparency: boolean; hasTranslucency: boolean; role: string; url: string;
}
export interface Detail {
  id: string; sourceZip: string; sourceSha256: string;
  metadata: {
    pieceId: string; pieceName: string; pieceType: string; displayName: string; officialTitle?: string;
    geometrySources: { geometry: string; texture?: string; bodySize?: string; armSize?: string; animated?: boolean; frames?: number; zone?: string[] }[];
    textureSources: { texture: string; animated?: boolean; frames?: number; useFaceUv?: boolean }[];
    animationSources: { name: string; animationFile: string }[];
    raw: unknown;
  };
  files: { path: string; size: number; kind: string }[];
  content: Content;
  classification: { category: string; confidence: number; skeletonBones: string[]; reasons: string[] };
  attachment: { bone: string; offset: Vec3; rotation: Vec3; scale: number; pivot: Vec3; source: string; reasons: string[] };
  override: Override | null;
  diagnostics: Diagnostic[];
  primaryModelId?: string | null; slimModelId?: string | null;
  textures: TextureInfo[]; models: IrModel[]; animations: IrAnimation[]; iconUrl: string;
}
export interface JavaStats { elements: number; exactRotations: number; approximatedRotations: number; maxRotationErrorPx: number; droppedFaces: number }
export interface JavaPreview {
  mcVersion: string; rotationMode: string; wearMode: 'head_slot' | 'limb_slot' | 'not_wearable' | 'emote'; category: string;
  unwornParts: string[];
  wearable?: { model: unknown; stats: JavaStats; diagnostics: Diagnostic[] };
  display?: { model: unknown; stats: JavaStats; diagnostics: Diagnostic[] };
  diagnostics: Diagnostic[]; textures: { path: string; mcmeta: unknown }[];
  emote: { frameCount: number; warnings: string[] } | null;
  equipment: {
    slot: 'chest' | 'legs' | 'feet'; fromTexture: boolean; fromGeometry: boolean; animated: boolean;
    frameCount: number; assetId: string; hasHumanoid: boolean; hasLeggings: boolean;
  } | null;
}
export interface PoseTransform { r: number[]; t: Vec3; s: Vec3 }
export type PoseFrame = Record<string, PoseTransform>;
export interface PoseData {
  name: string; length: number; loop: boolean | string; fps: number;
  rig: { name: string; parent?: string; pivot: Vec3; aliases?: string[] }[];
  frames: PoseFrame[];
}
export type ReportStatus = 'wearable' | 'wearable_with_dependency' | 'display_only' | 'emote' | 'unsupported' | 'failed';
export interface ExportReportItem {
  id: string; name: string; sourceZip: string; category: string; wearMode: string; status: ReportStatus;
  dependencies: string[]; files: string[]; diagnostics: Diagnostic[];
}
export interface ExportDetail extends ExportRecord {
  report?: {
    reports: ExportReportItem[];
    validation: { ok: boolean; checks: number; issues: { level: string; file?: string; cosmetic?: string; message: string }[]; summary: string };
    instructions: string;
  };
}
export interface ExportRequest {
  plugin: PluginId; pluginVersion?: string; mcVersion: string; namespace: string; frameTime?: number;
  cosmeticIds?: string[]; allowUnverifiedVersion?: boolean;
  /** Use a rendered PNG of the model as the inventory icon (server default true). */
  flatIcon?: boolean;
}
export interface IconParams {
  size: number; yaw: number; pitch: number; padding: number; ambient: number; diffuse: number;
  lx: number; ly: number; lz: number; frame: number; player: boolean; slim: boolean;
}

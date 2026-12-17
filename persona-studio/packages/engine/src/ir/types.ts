/**
 * Universal intermediate representation (IR).
 *
 * IR space = Blockbench space in pixels: Y up, the player faces -Z (north), the player's
 * right side is +X, feet at Y=0. Bedrock geometry is converted on import (X is negated).
 */
export type Vec3 = [number, number, number];

export type FaceName = 'north' | 'east' | 'south' | 'west' | 'up' | 'down';
export const FACE_NAMES: FaceName[] = ['north', 'east', 'south', 'west', 'up', 'down'];

export interface IrFace {
  /** [u1, v1, u2, v2] in texels of ONE animation frame; u2 < u1 (or v2 < v1) means mirrored. */
  uv: [number, number, number, number];
  /** Texture id, see PersonaCosmetic.textures. */
  texture: string;
  /** UV rotation in degrees (0/90/180/270). */
  rotation?: number;
}

export interface IrCube {
  id: string;
  name: string;
  from: Vec3;
  to: Vec3;
  /** Rotation pivot. */
  origin: Vec3;
  /** Euler rotation in degrees, Blockbench convention (applied Z, then Y, then X). */
  rotation: Vec3;
  inflate: number;
  mirror: boolean;
  faces: Partial<Record<FaceName, IrFace>>;
}

export interface IrBone {
  id: string;
  name: string;
  /** Persona skeleton bone this bone hangs off (head, body, leftArm, ...), if any. */
  skeletonParent?: string;
  parent?: string;
  pivot: Vec3;
  rotation: Vec3;
  cubes: IrCube[];
  children: string[];
  /** 'reconstructed' marks bones synthesised from textures/metadata rather than source geometry. */
  provenance?: 'original' | 'reconstructed';
}

export interface IrTexture {
  id: string;
  /** File name inside the source package. */
  sourceFile: string;
  /** Full sheet size. */
  width: number;
  height: number;
  /** Size of a single animation frame (equals sheet size when not animated). */
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  /** How the frames were laid out and how confident detection is. */
  layout: TextureLayout;
  hasTransparency: boolean;
  hasTranslucency: boolean;
  /** PNG bytes of the full sheet. */
  png: Uint8Array;
  /** Role of this texture in the persona piece. */
  role: 'geometry' | 'body_layer' | 'face_layer';
  /** Frame time in ticks declared by the source (Java .mcmeta); the export frame time overrides it. */
  sourceFrameTime?: number;
}

export interface TextureLayout {
  kind: 'single' | 'vertical_strip' | 'horizontal_strip' | 'grid';
  columns: number;
  rows: number;
  /** Frames declared in metadata, if any. */
  declaredFrames?: number;
  /** Where the frame count came from. */
  source: 'metadata' | 'detected' | 'metadata+detected';
  notes: string[];
}

export interface IrModel {
  /** Geometry identifier, e.g. geometry.cauldron.hat.medium */
  identifier: string;
  bodySize?: BodySize;
  armSize?: ArmSize;
  textureWidth: number;
  textureHeight: number;
  bones: IrBone[];
  /** Texture used by all cubes of this model. */
  textureId: string;
  provenance: 'original' | 'reconstructed';
  /** Faces whose dead (empty-on-every-frame) UV rects were filled from the opposite face before export. */
  filledFaces?: number;
  /** Zero-thickness rotated planes given a real 2 px thickness for front visibility (back pieces). */
  thickenedPlanes?: number;
}

export type BodySize = 'tall' | 'medium' | 'small' | 'smaller';
export type ArmSize = 'wide' | 'slim';

export type Interpolation = 'linear' | 'catmullrom' | 'step' | 'bezier';

export interface IrKeyframe {
  time: number;
  /** Value before the keyframe (pre) and after it (post); equal unless discontinuous. */
  pre: Vec3;
  post: Vec3;
  interpolation: Interpolation;
  /** Molang expressions that could not be evaluated statically. */
  expressions?: string[];
  /**
   * Original Molang sources per component for pre/post (null = plain number), already converted to
   * Blockbench convention through `sign`. Evaluated per sample time by the animation sampler.
   */
  molang?: { pre: (string | null)[]; post: (string | null)[]; sign: Vec3 };
}

export interface IrBoneTrack {
  bone: string;
  rotation: IrKeyframe[];
  position: IrKeyframe[];
  scale: IrKeyframe[];
}

export interface IrAnimation {
  name: string;
  length: number;
  loop: boolean | 'hold_on_last_frame';
  overridePrevious: boolean;
  tracks: IrBoneTrack[];
  /** Channel values are converted to Blockbench convention (X/Y rotation and X position negated). */
  convention: 'blockbench';
  warnings: string[];
}

export type PieceType =
  | 'persona_head' | 'persona_hood' | 'persona_face_accessory' | 'persona_back' | 'persona_top'
  | 'persona_bottom' | 'persona_outerwear' | 'persona_dress' | 'persona_feet' | 'persona_hand'
  | 'persona_emote' | string;

export type CosmeticCategory =
  | 'head' | 'face' | 'back' | 'body' | 'legs' | 'feet' | 'arms' | 'full_body' | 'held' | 'emote';

export type AttachmentBone = 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg' | 'root';

export interface Attachment {
  /** Primary bone the cosmetic follows. */
  bone: AttachmentBone;
  /** Extra offset applied on top of the computed transform (pixels / degrees / factor). */
  offset: Vec3;
  rotation: Vec3;
  scale: number;
  /** Rotation pivot in IR space (pixels). */
  pivot: Vec3;
  source: 'auto' | 'manual';
  reasons: string[];
}

export interface Classification {
  category: CosmeticCategory;
  confidence: number;
  /** Persona skeleton bones referenced by the geometry. */
  skeletonBones: string[];
  reasons: string[];
}

export interface Diagnostic {
  level: 'info' | 'warning' | 'error';
  code: string;
  message: string;
}

export interface PersonaSourceFile {
  path: string;
  size: number;
  kind: 'metadata' | 'manifest' | 'geometry' | 'animation' | 'texture' | 'lang' | 'other';
}

export interface PersonaMetadata {
  pieceId: string;
  pieceName: string;
  pieceType: PieceType;
  displayName: string;
  /** Title from the package's en_US.lang, if present. */
  officialTitle?: string;
  geometrySources: Array<{
    geometry: string; texture?: string; bodySize?: BodySize; armSize?: ArmSize;
    animated?: boolean; frames?: number; zone?: string[];
  }>;
  textureSources: Array<{ texture: string; animated?: boolean; frames?: number; useFaceUv?: boolean }>;
  animationSources: Array<{ name: string; animationFile: string }>;
  raw: unknown;
}

/** One persona ZIP == one cosmetic. */
export interface PersonaCosmetic {
  /** Stable slug derived from the display name and piece id. */
  id: string;
  sourceZip: string;
  sourceSha256: string;
  metadata: PersonaMetadata;
  files: PersonaSourceFile[];
  /** What the ZIP actually contains. */
  content: 'geometry' | 'texture_only' | 'animation_only' | 'empty';
  textures: IrTexture[];
  /** All geometry variants from the package. */
  models: IrModel[];
  animations: IrAnimation[];
  /** The variant chosen for the Java export (Steve/wide) and the Alex/slim one when different. */
  primaryModelId?: string;
  slimModelId?: string;
  classification: Classification;
  attachment: Attachment;
  diagnostics: Diagnostic[];
}

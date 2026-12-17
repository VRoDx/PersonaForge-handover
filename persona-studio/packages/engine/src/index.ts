import type { PersonaCosmetic } from './ir/types.js';
import { buildBbmodel, buildJavaBbmodel } from './convert/bbmodel.js';
import { convertCosmeticParts, type AttachmentOverride, type ConvertedCosmetic } from './convert/pipeline.js';
import { rotationModeFor } from './convert/javaModel.js';
import { iconFor } from './render/icon.js';
import { writeZip } from './archive/writeZip.js';
import { json, compareVersions, itemModel, type ExportResult, type ExportTarget, type Exporter, type PluginId, type PluginProfile } from './exporters/common.js';
import { ITEMSADDER, exportItemsAdder } from './exporters/itemsadder.js';
import { NEXO, ORAXEN, exportNexo, exportOraxen } from './exporters/oraxenNexo.js';
import { CRAFTENGINE, HMCCOSMETICS, exportCraftEngine, exportHmcc } from './exporters/hmccCraftEngine.js';
import { validateExport, type ValidationReport } from './validate/exportValidator.js';

export * from './ir/types.js';
export { inspectPersonaZip, inspectUpload, slugify, type InspectResult } from './source/inspect.js';
export { inspectJavaPackEntries, looksLikeJavaPack } from './source/javaPack.js';
export { convertCosmetic, convertCosmeticParts, fillDeadFaces, preparedModel, type ConvertOptions, type ConvertedCosmetic, type AttachmentOverride, type CosmeticZone } from './convert/pipeline.js';
export { buildBbmodel, buildJavaBbmodel } from './convert/bbmodel.js';
export { buildJavaModel, rotationModeFor, HEAD_PX_PER_UNIT, PLAYER_NECK_Y, type JavaModel } from './convert/javaModel.js';
export { renderIcon, renderIconImage, collectQuads, renderQuads, bestFrame, type IconOptions } from './render/rasterizer.js';
export { iconFor } from './render/icon.js';
export { renderEmoteIcon, renderOnPlayer, mannequinBoxes, keyPoseTime } from './render/mannequin.js';
export { poseAt, PERSONA_RIG } from './animation/rig.js';
export { bakeIaEmote, buildEmoteFile } from './animation/itemsadderEmote.js';
export { synthesizeAmbientAnimation, flapParams, poseModel, animatesModelBones } from './animation/synth.js';
export { writeZip } from './archive/writeZip.js';
export { readZip, UnsafeArchiveError } from './archive/safeZip.js';
export type { ExportTarget, PluginId, PluginProfile, ExportResult, CosmeticExportReport } from './exporters/common.js';
export { validateExport, type ValidationReport } from './validate/exportValidator.js';

export const PLUGINS: Record<PluginId, PluginProfile> = {
  itemsadder: ITEMSADDER, oraxen: ORAXEN, hmccosmetics: HMCCOSMETICS, nexo: NEXO, craftengine: CRAFTENGINE,
};

const EXPORTERS: Record<PluginId, Exporter> = {
  itemsadder: exportItemsAdder, oraxen: exportOraxen, hmccosmetics: exportHmcc, nexo: exportNexo, craftengine: exportCraftEngine,
};

export class UnsupportedTargetError extends Error {}

/** Minecraft versions offered in the UI; anything from 1.21.4 up is accepted. */
export const MC_VERSIONS = ['1.21.4', '1.21.5', '1.21.6', '1.21.8', '1.21.10', '1.21.11', '26.1', '26.3'];

/** Throws when the target cannot be exported; returns non-fatal notes otherwise. */
export function checkTarget(t: ExportTarget, allowUnverifiedVersion = false): string[] {
  const p = PLUGINS[t.plugin];
  if (!p) throw new UnsupportedTargetError(`Unknown plugin ${t.plugin}`);
  if (!/^\d+(\.\d+){1,2}$/.test(t.mcVersion)) throw new UnsupportedTargetError(`"${t.mcVersion}" is not a Minecraft version`);
  if (compareVersions(t.mcVersion, p.minMc) < 0) {
    throw new UnsupportedTargetError(`${p.name} export targets Minecraft ${p.minMc}+ (item_model / equippable / modern emotes). ${t.mcVersion} is not supported.`);
  }
  if (!/^[a-z0-9_]{1,32}$/.test(t.namespace)) throw new UnsupportedTargetError('Namespace must be 1-32 characters of a-z, 0-9 and _');
  const notes: string[] = [];
  if (!p.versions.includes(t.pluginVersion)) {
    if (!allowUnverifiedVersion) {
      throw new UnsupportedTargetError(`${p.name} ${t.pluginVersion} has not been verified. Verified: ${p.versions.join(', ')}. Pass allowUnverifiedVersion to export anyway.`);
    }
    notes.push(`${p.name} ${t.pluginVersion} is not a verified version; the ${p.versions[0]} format was used.`);
  }
  return notes;
}

export interface PackageOptions extends ExportTarget {
  frameTime?: number;
  overrides?: Record<string, AttachmentOverride>;
  allowUnverifiedVersion?: boolean;
  /** Skip the editable Blockbench projects and icons (smaller package). */
  skipProjects?: boolean;
  onProgress?: (fraction: number) => void | Promise<void>;
}

export interface PackageResult {
  zip: Uint8Array;
  files: Map<string, Uint8Array | string>;
  export: ExportResult;
  validation: ValidationReport;
  converted: ConvertedCosmetic[];
}

/** Full pipeline: convert → plugin export → BBModels → icons → validation → installation ZIP. */
export async function buildPackage(cosmetics: PersonaCosmetic[], opts: PackageOptions): Promise<PackageResult> {
  const notes = checkTarget(opts, opts.allowUnverifiedVersion);
  // Full-body pieces split into several wearable items (hood + top + legs); each entry exports like any piece.
  const converted: ConvertedCosmetic[] = [];
  for (let i = 0; i < cosmetics.length; i++) {
    converted.push(...convertCosmeticParts(cosmetics[i], { mcVersion: opts.mcVersion, namespace: opts.namespace, frameTime: opts.frameTime, overrides: opts.overrides }));
    if (i % 4 === 3) await opts.onProgress?.(0.5 * (i + 1) / cosmetics.length);
  }
  if (opts.flatIcon !== false) {
    // 64 px keeps the sprite crisp in inventories and is a power of two (some pack validators insist on it).
    for (const c of converted) if (itemModel(c)) c.iconPng = iconFor(c.cosmetic, { size: 64, padding: 0.04 });
  } else for (const c of converted) c.flatIcon = false;
  const result = EXPORTERS[opts.plugin](converted, opts);
  for (const n of notes) result.diagnostics.push({ level: 'warning', code: 'target.unverified_version', message: n });
  const files = result.files;
  if (!opts.skipProjects) {
    for (let i = 0; i < converted.length; i++) {
      const c = converted[i];
      const dir = `_persona_studio/${c.itemId}`;
      const projCosmetic = c.itemId === c.cosmetic.id ? c.cosmetic : cosmetics.find((p) => p.id === c.cosmetic.id) ?? c.cosmetic;
      files.set(`${dir}/${c.itemId}.bbmodel`, buildBbmodel(projCosmetic, opts.frameTime));
      const m = itemModel(c);
      if (m) {
        const tex = Object.entries(m.model.textures).filter(([k]) => k !== 'particle').map(([key, path]) => ({ key, path, texture: c.textures.find((t) => t.path === path)!.source }));
        files.set(`${dir}/${c.itemId}.java.bbmodel`, buildJavaBbmodel(c.itemId, m.model, tex, opts.frameTime));
      }
      files.set(`${dir}/icon.png`, iconFor(c.cosmetic, { size: 128 }));
      if (i % 4 === 3) await opts.onProgress?.(0.5 + 0.4 * (i + 1) / converted.length);
    }
  }
  files.set('INSTALL.md', result.instructions);
  // Full-body pieces export as several wearable items, so the exporter is expected to cover every converted item.
  const validation = validateExport(result, opts, converted.length);
  files.set('_persona_studio/report.json', json({
    generator: 'Persona Studio', target: { plugin: opts.plugin, pluginVersion: opts.pluginVersion, mcVersion: opts.mcVersion, namespace: opts.namespace, rotationMode: rotationModeFor(opts.mcVersion) },
    cosmetics: result.reports, diagnostics: result.diagnostics,
    validation: { ok: validation.ok, checks: validation.checks, summary: validation.summary, issues: validation.issues },
  }));
  await opts.onProgress?.(0.95);
  const zip = await writeZip(files);
  return { zip, files, export: result, validation, converted };
}

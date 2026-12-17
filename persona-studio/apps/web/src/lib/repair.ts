import type { Diagnostic, ExportReportItem, JavaPreview } from '../api/types';

const BY_CODE: Record<string, string> = {
  'java.rotation_approximated': 'Rotations were snapped to what this version supports. Target Minecraft 1.21.11+ (multi-axis rotation) for exact results.',
  'java.nested_rotation': 'Nested rotations were folded into the cube; flatten the rotation hierarchy in Blockbench if the result looks off.',
  'java.out_of_bounds': 'Geometry exceeds the ±16-unit model bounds and was clamped. Reduce the attachment scale or offset, or accept display clipping.',
  'java.translation_clamped': 'The display translation exceeded the allowed range and was clamped. Lower the offset in the attachment editor.',
  'java.too_large': 'The model is larger than a block. Lower the attachment scale or split it into smaller parts.',
  'java.empty': 'No faces survived conversion. Check that the geometry has textures and that the faces are within bounds.',
  'wear.unsupported': 'Requires a custom player model; use the display-item (held / item_display) variant instead.',
  'wear.partial': 'Only the head/back parts can be worn; the remaining parts need a custom player model or armor layer.',
  'texture.body_layer_unmapped': 'Texture-only body layers paint over the player skin, which a Java item model cannot reproduce. Apply the texture through a skin/armor overlay in your plugin or resource pack.',
  'convert.no_model': 'No geometry is available (texture-only or animation-only package). Nothing can be converted into a Java model.',
  'geometry.reconstructed': 'Geometry was reconstructed from the texture; verify proportions in the 3D editor before exporting.',
  'convert.reconstructed': 'Geometry was reconstructed from the texture; verify proportions in the 3D editor before exporting.',
  'hmcc.slot_unsupported': 'HMCCosmetics cannot place this item in the slot; choose another slot or use ItemsAdder/Oraxen behaviours.',
  'hmcc.emote_deprecated': 'HMCCosmetics emotes are deprecated; export emotes with ItemsAdder instead.',
  'oraxen.no_emotes': 'Oraxen has no native player-animation format; export emotes with ItemsAdder.',
  'nexo.no_emotes': 'Nexo has no native player-animation format; export emotes with ItemsAdder.',
  'craftengine.no_emotes': 'CraftEngine has no native player-animation format; export emotes with ItemsAdder.',
  'emote.unmapped_bone': 'The animation animates a bone the Java emote format does not know; that motion is dropped.',
  'emote.conversion': 'A Molang expression or channel could not be baked statically; check the emote in-game.',
};

export function suggestionsFor(diags: Diagnostic[]): string[] {
  const out = new Set<string>();
  for (const d of diags) { const s = BY_CODE[d.code]; if (s) out.add(s); }
  return [...out];
}

/** Repair hints derived from the Java preview of one cosmetic. */
export function javaSuggestions(j: JavaPreview): string[] {
  const out = new Set<string>();
  const stats = j.wearable?.stats ?? j.display?.stats;
  const all = [...j.diagnostics, ...(j.wearable?.diagnostics ?? []), ...(j.display?.diagnostics ?? [])];
  suggestionsFor(all).forEach((s) => out.add(s));
  if (stats && stats.approximatedRotations > 0 && j.rotationMode !== 'multi_axis') {
    out.add(`${stats.approximatedRotations} rotation(s) approximated (max error ${stats.maxRotationErrorPx}px) in ${j.mcVersion}. Target 1.21.11+ for exact multi-axis rotations.`);
  } else if (stats && stats.approximatedRotations > 0) {
    out.add(`${stats.approximatedRotations} rotation(s) approximated even in multi-axis mode (max error ${stats.maxRotationErrorPx}px). Round the cube rotations in Blockbench.`);
  }
  if (stats && stats.droppedFaces > 0) out.add(`${stats.droppedFaces} face(s) were dropped (invalid UV or outside the model bounds). Reduce the scale or inspect the UVs.`);
  if (j.wearMode === 'not_wearable') out.add('Not wearable: requires a custom player model. Use the display-item variant (held/item_display) instead.');
  if (j.unwornParts.length) out.add(`Parts not worn (${j.unwornParts.join(', ')}): only head/back geometry can be attached to an item; the rest needs a custom player model.`);
  if (j.wearMode === 'head_slot' && j.category === 'back') out.add('Back items are worn on the head slot behind the torso, so they lean with the body while sneaking; adjust the offset in the 3D editor if it floats or clips.');
  return [...out];
}

/** Repair hints for one row of an export report. */
export function reportSuggestions(r: ExportReportItem): string[] {
  const out = new Set<string>();
  suggestionsFor(r.diagnostics).forEach((s) => out.add(s));
  switch (r.status) {
    case 'unsupported':
      if (!r.diagnostics.length) out.add('Unsupported by this plugin/version. Try ItemsAdder, or review the package contents in the Inspector.');
      break;
    case 'failed': out.add('Conversion failed — see diagnostics and the Inspector for the offending file.'); break;
    case 'display_only': out.add('Exported as a display item only (not wearable). A wearable version needs a custom player model.'); break;
    case 'wearable_with_dependency': out.add(`Needs ${r.dependencies.length ? r.dependencies.join(', ') : 'a companion plugin'} to be worn in-game.`); break;
    default: break;
  }
  return [...out];
}

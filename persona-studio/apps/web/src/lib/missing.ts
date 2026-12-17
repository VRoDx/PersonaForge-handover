import type { Detail } from '../api/types';

/** Explains what the source package lacks, based on its content classification. */
export function missingInfo(d: Detail): string[] {
  const out: string[] = [];
  const reconstructed = d.models.some((m) => m.provenance === 'reconstructed');
  if (d.content === 'texture_only') {
    out.push('The package ships only a texture (a body-layer / skin-layer piece) and no geometry. Persona body layers are painted onto the player skin, which a Java item model cannot reproduce.');
    out.push(reconstructed
      ? 'The 3D shape shown here was reconstructed from the texture and metadata, so proportions are approximate.'
      : 'No geometry could be reconstructed; the Java export will mark this cosmetic as unsupported (or display-only).');
  } else if (d.content === 'animation_only') {
    out.push('The package contains only an animation (an emote) — there is no geometry or texture to render. It can only be exported as an emote by plugins that support animation formats.');
  } else if (d.content === 'empty') {
    out.push('The package contains no usable geometry, texture or animation.');
  } else if (reconstructed) {
    out.push('Some geometry in this package was reconstructed rather than read from source geometry files.');
  }
  if (d.content === 'geometry' && !d.textures.length) out.push('Geometry is present but no texture was found; models will render untextured.');
  if (d.content === 'geometry' && !d.metadata.officialTitle) out.push('No official title (texts/en_US.lang) — the display name was derived from the piece name.');
  return out;
}

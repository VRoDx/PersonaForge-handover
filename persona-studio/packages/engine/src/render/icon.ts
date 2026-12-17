import type { PersonaCosmetic } from '../ir/types.js';
import { encodePng, newImage } from '../source/png.js';
import { renderEmoteIcon } from './mannequin.js';
import { bestFrame, renderIcon, textureImage, type IconOptions } from './rasterizer.js';

/** Back pieces read best from behind; everything else from the front-left. */
export function defaultIconView(cos: PersonaCosmetic): { yaw: number; pitch: number } {
  return cos.classification.category === 'back' ? { yaw: 155, pitch: 12 } : { yaw: 25, pitch: 20 };
}

/** Inventory icon for a cosmetic: rendered model, emote key pose, or a texture thumbnail when there is no geometry. */
export function iconFor(cos: PersonaCosmetic, opts: IconOptions = {}): Uint8Array {
  const size = opts.size ?? 128;
  if (cos.classification.category === 'emote') return renderEmoteIcon(cos, { size, ...opts });
  const model = cos.models.find((m) => m.identifier === cos.primaryModelId);
  if (model && model.bones.some((b) => b.cubes.length)) {
    const tex = cos.textures.find((t) => t.id === model.textureId);
    return renderIcon(model, cos.textures, { ...defaultIconView(cos), frame: tex ? bestFrame(tex) : 0, ...opts, size });
  }
  const t = cos.textures[0];
  const out = newImage(size, size);
  if (t) {
    // Nearest-neighbour thumbnail of the most filled frame.
    const img = textureImage(t);
    const f = opts.frame ?? bestFrame(t);
    const fx = (f % t.layout.columns) * t.frameWidth, fy = Math.floor(f / t.layout.columns) * t.frameHeight;
    const k = Math.max(t.frameWidth, t.frameHeight);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const sx = Math.floor((x / size) * k), sy = Math.floor((y / size) * k);
      if (sx >= t.frameWidth || sy >= t.frameHeight) continue;
      const s = ((fy + sy) * img.width + fx + sx) * 4, d = (y * size + x) * 4;
      out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
    }
  }
  return encodePng(out);
}

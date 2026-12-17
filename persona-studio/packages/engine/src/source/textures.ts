import type { IrTexture, TextureLayout } from '../ir/types.js';
import { decodePng, type RgbaImage } from './png.js';

/** Mean absolute per-channel difference between two equally sized regions (0..255). */
function regionDiff(img: RgbaImage, ax: number, ay: number, bx: number, by: number, w: number, h: number): number {
  let sum = 0;
  const step = Math.max(1, Math.floor(Math.max(w, h) / 64));
  let n = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const a = ((ay + y) * img.width + ax + x) * 4, b = ((by + y) * img.width + bx + x) * 4;
    const aa = img.data[a + 3], ba = img.data[b + 3];
    sum += Math.abs(aa - ba);
    if (aa || ba) for (let c = 0; c < 3; c++) sum += Math.abs(img.data[a + c] - img.data[b + c]);
    n += 4;
  }
  return n ? sum / n : 0;
}

/**
 * Works out how animation frames are arranged on a sheet. Metadata gives the frame count; the sheet
 * proportions decide between a vertical strip, a horizontal strip and a grid. Without metadata, a
 * sheet whose height is a whole multiple of its width is treated as a vertical strip.
 */
export function detectLayout(img: RgbaImage, declaredFrames: number | undefined, animated: boolean | undefined, frameHint?: { w: number; h: number }): { layout: TextureLayout; frameWidth: number; frameHeight: number; frameCount: number } {
  const { width: W, height: H } = img;
  const notes: string[] = [];
  const single = (why: string, source: TextureLayout['source'] = 'detected') => {
    notes.push(why);
    return { layout: { kind: 'single' as const, columns: 1, rows: 1, declaredFrames, source, notes }, frameWidth: W, frameHeight: H, frameCount: 1 };
  };
  const n = declaredFrames && declaredFrames > 1 ? Math.floor(declaredFrames) : undefined;
  if (n) {
    type Cand = { kind: TextureLayout['kind']; cols: number; rows: number; fw: number; fh: number; score: number };
    const cands: Cand[] = [];
    const push = (kind: TextureLayout['kind'], cols: number, rows: number) => {
      if (W % cols || H % rows) return;
      const fw = W / cols, fh = H / rows;
      // Prefer frames that match the geometry's UV space, then square / power-of-two frames.
      let score = 0;
      if (frameHint && fw === frameHint.w && fh === frameHint.h) score += 4;
      if (fw === fh) score += 2;
      if ((fw & (fw - 1)) === 0 && (fh & (fh - 1)) === 0) score += 1;
      if (kind === 'vertical_strip') score += 0.5;
      cands.push({ kind, cols, rows, fw, fh, score });
    };
    push('vertical_strip', 1, n);
    push('horizontal_strip', n, 1);
    for (let cols = 2; cols < n; cols++) if (n % cols === 0) push('grid', cols, n / cols);
    if (!cands.length) return single(`Metadata declares ${n} frames but ${W}x${H} cannot be divided evenly; treated as a single frame.`, 'metadata');
    cands.sort((a, b) => b.score - a.score);
    const c = cands[0];
    let diff = 0;
    for (let f = 1; f < n; f++) {
      const ax = ((f - 1) % c.cols) * c.fw, ay = Math.floor((f - 1) / c.cols) * c.fh;
      const bx = (f % c.cols) * c.fw, by = Math.floor(f / c.cols) * c.fh;
      diff += regionDiff(img, ax, ay, bx, by, c.fw, c.fh);
    }
    diff /= n - 1;
    notes.push(`Frame ${c.fw}x${c.fh}, ${c.cols} column(s) x ${c.rows} row(s); mean adjacent-frame difference ${diff.toFixed(1)}.`);
    if (cands.length > 1) notes.push(`Other possible layouts rejected: ${cands.slice(1).map((x) => `${x.kind} ${x.fw}x${x.fh}`).join(', ')}.`);
    return { layout: { kind: c.kind, columns: c.cols, rows: c.rows, declaredFrames, source: 'metadata+detected', notes }, frameWidth: c.fw, frameHeight: c.fh, frameCount: n };
  }
  if (animated !== false && H > W && H % W === 0 && (!frameHint || frameHint.h !== H)) {
    const rows = H / W;
    notes.push(`No frame count in metadata; height is ${rows}x the width, so the sheet is read as ${rows} stacked ${W}x${W} frames.`);
    return { layout: { kind: 'vertical_strip', columns: 1, rows, declaredFrames, source: 'detected', notes }, frameWidth: W, frameHeight: W, frameCount: rows };
  }
  return single('Single frame.', declaredFrames ? 'metadata' : 'detected');
}

export function buildTexture(id: string, sourceFile: string, png: Uint8Array, role: IrTexture['role'], declaredFrames?: number, animated?: boolean): { texture: IrTexture; image: RgbaImage } {
  const image = decodePng(png);
  const d = detectLayout(image, declaredFrames, animated);
  let transparent = false, translucent = false;
  for (let i = 3; i < image.data.length; i += 4) {
    const a = image.data[i];
    if (a < 255) { transparent = true; if (a > 0) { translucent = true; break; } }
  }
  return {
    image,
    texture: {
      id, sourceFile, width: image.width, height: image.height, frameWidth: d.frameWidth, frameHeight: d.frameHeight,
      frameCount: d.frameCount, layout: d.layout, hasTransparency: transparent, hasTranslucency: translucent, png, role,
    },
  };
}

/**
 * Minecraft only animates vertical strips natively (or uniform grids via width/height in mcmeta, read
 * row by row). Returns the frames re-stacked vertically when the layout is something else.
 */
export function toVerticalStrip(img: RgbaImage, t: IrTexture): RgbaImage {
  if (t.layout.kind === 'single' || t.layout.kind === 'vertical_strip') return img;
  const out: RgbaImage = { width: t.frameWidth, height: t.frameHeight * t.frameCount, data: new Uint8Array(t.frameWidth * t.frameHeight * t.frameCount * 4) };
  for (let f = 0; f < t.frameCount; f++) {
    const sx = (f % t.layout.columns) * t.frameWidth, sy = Math.floor(f / t.layout.columns) * t.frameHeight;
    for (let y = 0; y < t.frameHeight; y++) {
      const s = ((sy + y) * img.width + sx) * 4, d = ((f * t.frameHeight + y) * out.width) * 4;
      out.data.set(img.data.subarray(s, s + t.frameWidth * 4), d);
    }
  }
  return out;
}

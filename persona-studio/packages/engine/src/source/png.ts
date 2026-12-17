import { PNG } from 'pngjs';

export interface RgbaImage { width: number; height: number; data: Uint8Array }

/** Some packers append padding after the IEND chunk, which pngjs rejects; cut the stream there. */
function trimTrailingGarbage(bytes: Uint8Array): Uint8Array {
  for (let i = bytes.length - 12; i >= 8; i--) {
    if (bytes[i] === 0x49 && bytes[i + 1] === 0x45 && bytes[i + 2] === 0x4e && bytes[i + 3] === 0x44) {
      const end = i + 8; // "IEND" (4) + CRC (4); the length field before i closes the chunk header
      return end <= bytes.length ? bytes.subarray(0, end) : bytes;
    }
  }
  return bytes;
}

export function decodePng(bytes: Uint8Array): RgbaImage {
  const buf = trimTrailingGarbage(bytes);
  const png = PNG.sync.read(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength));
  return { width: png.width, height: png.height, data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.byteLength) };
}

export function encodePng(img: RgbaImage): Uint8Array {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
  return new Uint8Array(PNG.sync.write(png, { colorType: 6 }));
}

export function newImage(width: number, height: number): RgbaImage {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

/** Copies a rectangle out of an image. */
export function crop(img: RgbaImage, x: number, y: number, w: number, h: number): RgbaImage {
  const out = newImage(w, h);
  for (let j = 0; j < h; j++) {
    const sy = y + j;
    if (sy < 0 || sy >= img.height) continue;
    for (let i = 0; i < w; i++) {
      const sx = x + i;
      if (sx < 0 || sx >= img.width) continue;
      const s = (sy * img.width + sx) * 4, d = (j * w + i) * 4;
      out.data[d] = img.data[s]; out.data[d + 1] = img.data[s + 1]; out.data[d + 2] = img.data[s + 2]; out.data[d + 3] = img.data[s + 3];
    }
  }
  return out;
}

export function blit(dst: RgbaImage, src: RgbaImage, dx: number, dy: number): void {
  for (let j = 0; j < src.height; j++) for (let i = 0; i < src.width; i++) {
    const x = dx + i, y = dy + j;
    if (x < 0 || y < 0 || x >= dst.width || y >= dst.height) continue;
    const s = (j * src.width + i) * 4, d = (y * dst.width + x) * 4;
    dst.data[d] = src.data[s]; dst.data[d + 1] = src.data[s + 1]; dst.data[d + 2] = src.data[s + 2]; dst.data[d + 3] = src.data[s + 3];
  }
}

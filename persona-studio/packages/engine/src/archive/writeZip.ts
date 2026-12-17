import yazl from 'yazl';

/** Builds a ZIP with deterministic entry order and timestamps. */
export function writeZip(files: Map<string, Uint8Array | string>): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const zip = new yazl.ZipFile();
    const mtime = new Date(Date.UTC(2020, 0, 1));
    for (const path of [...files.keys()].sort()) {
      const v = files.get(path)!;
      zip.addBuffer(typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.buffer, v.byteOffset, v.byteLength), path, { mtime, mode: 0o644 });
    }
    const chunks: Buffer[] = [];
    zip.outputStream.on('data', (c: Buffer) => chunks.push(c));
    zip.outputStream.on('error', reject);
    zip.outputStream.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    zip.end();
  });
}

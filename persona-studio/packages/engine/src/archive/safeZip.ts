import yauzl from 'yauzl';

export class UnsafeArchiveError extends Error {}

export interface ZipEntry { path: string; data: Uint8Array }

export interface ZipLimits {
  maxEntries?: number;
  maxEntryBytes?: number;
  maxTotalBytes?: number;
}

const DEFAULTS: Required<ZipLimits> = { maxEntries: 5000, maxEntryBytes: 128 * 1024 * 1024, maxTotalBytes: 512 * 1024 * 1024 };

/** Normalises an archive path and rejects traversal / absolute paths. */
export function safePath(name: string): string {
  const p = name.replace(/\\/g, '/');
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p) || p.split('/').some((s) => s === '..')) {
    throw new UnsafeArchiveError(`Unsafe path in archive: ${name}`);
  }
  return p.replace(/^\.\//, '');
}

/** Entry name as text: UTF-8 when flagged or valid, otherwise Latin-1 so that no byte is lost. */
function entryName(entry: yauzl.Entry): string {
  const raw = entry.fileName as unknown as Buffer;
  if (entry.generalPurposeBitFlag & 0x800) return raw.toString('utf8');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { return raw.toString('latin1'); }
}

/** Reads a ZIP from memory with zip-slip and zip-bomb protection. Directories are skipped. */
export function readZip(buf: Uint8Array, limits: ZipLimits = {}): Promise<ZipEntry[]> {
  const lim = { ...DEFAULTS, ...limits };
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength), { lazyEntries: true, decodeStrings: false }, (err, zip) => {
      if (err || !zip) return reject(new UnsafeArchiveError(`Not a readable ZIP archive: ${err?.message ?? 'unknown error'}`));
      const out: ZipEntry[] = [];
      let total = 0;
      let count = 0;
      const fail = (e: Error) => { zip.close(); reject(e); };
      zip.on('error', (e) => reject(new UnsafeArchiveError(`Corrupt ZIP archive: ${e.message}`)));
      zip.on('end', () => resolve(out));
      zip.on('entry', (entry: yauzl.Entry) => {
        // Names are decoded here rather than by yauzl, which aborts the whole archive on a directory entry
        // named "/" (written by some persona packers). Directory entries carry no data and are skipped.
        const name = entryName(entry);
        if (/[\\/]$/.test(name)) return zip.readEntry();
        if (++count > lim.maxEntries) return fail(new UnsafeArchiveError(`Archive has more than ${lim.maxEntries} entries`));
        if (entry.uncompressedSize > lim.maxEntryBytes) return fail(new UnsafeArchiveError(`Entry too large: ${name}`));
        let path: string;
        try { path = safePath(name); } catch (e) { return fail(e as Error); }
        zip.openReadStream(entry, (e2, stream) => {
          if (e2 || !stream) return fail(new UnsafeArchiveError(`Cannot read ${name}: ${e2?.message}`));
          const chunks: Buffer[] = [];
          let size = 0;
          stream.on('data', (c: Buffer) => {
            size += c.length; total += c.length;
            if (size > lim.maxEntryBytes || total > lim.maxTotalBytes) { stream.destroy(); fail(new UnsafeArchiveError('Archive expands beyond the allowed size')); return; }
            chunks.push(c);
          });
          stream.on('error', (e3) => fail(new UnsafeArchiveError(`Cannot read ${name}: ${e3.message}`)));
          stream.on('end', () => { out.push({ path, data: new Uint8Array(Buffer.concat(chunks)) }); zip.readEntry(); });
        });
      });
      zip.readEntry();
    });
  });
}

export const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6);

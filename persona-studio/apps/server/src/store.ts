import { mkdir, readFile, readdir, rm, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { inspectPersonaZip, type AttachmentOverride, type PersonaCosmetic, type PluginId } from '@persona-studio/engine';

export interface ExportRecord {
  id: string; createdAt: string; plugin: PluginId; pluginVersion: string; mcVersion: string; namespace: string; flatIcon?: boolean;
  cosmeticIds: string[]; status: 'queued' | 'running' | 'done' | 'failed'; progress: number; error?: string;
  summary?: { counts: Record<string, number>; validation: { ok: boolean; summary: string; errors: number; warnings: number } };
}

export interface ProjectRecord {
  id: string; name: string; createdAt: string; updatedAt: string;
  /** cosmetic id → original persona ZIP file name (the ZIP itself is kept under sources/). */
  sources: Record<string, { file: string; sha256: string }>;
  overrides: Record<string, AttachmentOverride>;
  exports: ExportRecord[];
  history: Array<{ at: string; event: string }>;
}

export class NotFoundError extends Error { statusCode = 404; }

const ID = /^[a-z0-9_]{1,80}$/;

/** File-backed project store. Original persona ZIPs are kept untouched; cosmetics are re-inspected from them on demand. */
export class Store {
  private cache = new Map<string, Map<string, PersonaCosmetic>>();
  private writes = new Map<string, Promise<void>>();
  constructor(private root: string) {}

  async init() { await mkdir(join(this.root, 'projects'), { recursive: true }); }
  private dir(pid: string) {
    if (!/^[a-f0-9]{8}$/.test(pid)) throw new NotFoundError('project not found');
    return join(this.root, 'projects', pid);
  }

  async list(): Promise<ProjectRecord[]> {
    const out: ProjectRecord[] = [];
    for (const d of await readdir(join(this.root, 'projects'))) {
      try { out.push(JSON.parse(await readFile(join(this.root, 'projects', d, 'project.json'), 'utf8'))); } catch { /* skip broken folders */ }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async create(name: string): Promise<ProjectRecord> {
    const now = new Date().toISOString();
    const p: ProjectRecord = { id: randomUUID().replace(/-/g, '').slice(0, 8), name: name.trim().slice(0, 80) || 'Untitled project', createdAt: now, updatedAt: now, sources: {}, overrides: {}, exports: [], history: [{ at: now, event: 'Project created' }] };
    await mkdir(join(this.dir(p.id), 'sources'), { recursive: true });
    await mkdir(join(this.dir(p.id), 'exports'), { recursive: true });
    await this.save(p, false);
    return p;
  }

  async get(pid: string): Promise<ProjectRecord> {
    try { return JSON.parse(await readFile(join(this.dir(pid), 'project.json'), 'utf8')); } catch { throw new NotFoundError('project not found'); }
  }

  /** Serialised atomic write per project. */
  async save(p: ProjectRecord, touch = true): Promise<void> {
    if (touch) p.updatedAt = new Date().toISOString();
    const file = join(this.dir(p.id), 'project.json');
    const prev = this.writes.get(p.id) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(async () => {
      const tmp = `${file}.${randomUUID().slice(0, 6)}.tmp`;
      await writeFile(tmp, JSON.stringify(p, null, 2));
      await rename(tmp, file);
    });
    this.writes.set(p.id, next);
    await next;
  }

  async remove(pid: string) {
    await this.get(pid);
    this.cache.delete(pid);
    await rm(this.dir(pid), { recursive: true, force: true });
  }

  log(p: ProjectRecord, event: string) {
    p.history.unshift({ at: new Date().toISOString(), event });
    p.history = p.history.slice(0, 200);
  }

  /** All cosmetics of a project, keyed by id (inspected lazily from the stored source ZIPs and cached). */
  async cosmetics(pid: string): Promise<Map<string, PersonaCosmetic>> {
    const hit = this.cache.get(pid);
    if (hit) return hit;
    const p = await this.get(pid);
    const map = new Map<string, PersonaCosmetic>();
    for (const [id, src] of Object.entries(p.sources)) {
      try {
        const c = await inspectPersonaZip(new Uint8Array(await readFile(this.sourcePath(pid, id))), src.file);
        c.id = id;
        map.set(id, c);
      } catch { /* source vanished: leave it out */ }
    }
    this.cache.set(pid, map);
    return map;
  }

  async cosmetic(pid: string, cid: string): Promise<PersonaCosmetic> {
    const c = (await this.cosmetics(pid)).get(cid);
    if (!c) throw new NotFoundError('cosmetic not found');
    return c;
  }

  sourcePath(pid: string, cid: string) {
    if (!ID.test(cid)) throw new NotFoundError('cosmetic not found');
    return join(this.dir(pid), 'sources', `${cid}.zip`);
  }

  async addCosmetic(p: ProjectRecord, c: PersonaCosmetic, zip: Uint8Array) {
    await writeFile(this.sourcePath(p.id, c.id), zip);
    p.sources[c.id] = { file: c.sourceZip, sha256: c.sourceSha256 };
    (await this.cosmetics(p.id)).set(c.id, c);
  }

  async removeCosmetic(pid: string, cid: string) {
    const p = await this.get(pid);
    if (!p.sources[cid]) throw new NotFoundError('cosmetic not found');
    delete p.sources[cid];
    delete p.overrides[cid];
    this.cache.get(pid)?.delete(cid);
    await rm(this.sourcePath(pid, cid), { force: true });
    this.log(p, `Removed ${cid}`);
    await this.save(p);
  }

  exportPath(pid: string, eid: string, ext: 'zip' | 'json') {
    if (!/^[a-f0-9]{8}$/.test(eid)) throw new NotFoundError('export not found');
    return join(this.dir(pid), 'exports', `${eid}.${ext}`);
  }
  hasExport(pid: string, eid: string) { return existsSync(this.exportPath(pid, eid, 'zip')); }
}

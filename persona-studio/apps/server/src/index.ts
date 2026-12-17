import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  MC_VERSIONS, PLUGINS, buildPackage, buildBbmodel, convertCosmetic, convertCosmeticParts, iconFor, inspectUpload, renderOnPlayer, renderEmoteIcon, renderIcon, poseAt, PERSONA_RIG,
  checkTarget, UnsupportedTargetError, rotationModeFor, type PersonaCosmetic, type PluginId, type AttachmentOverride, type Vec3,
} from '@persona-studio/engine';
import { NotFoundError, Store, type ExportRecord } from './store.js';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(process.env.DATA_DIR ?? 'data');
const WEB = resolve(process.env.WEB_DIST ?? resolve(here, '../../web/dist'));
const store = new Store(DATA);
await store.init();

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' }, bodyLimit: 10 * 1024 * 1024 });
await app.register(multipart, { limits: { fileSize: 256 * 1024 * 1024, files: 200 } });

/** JSON-safe cosmetic view (texture bytes replaced by URLs). */
function dto(pid: string, c: PersonaCosmetic, override?: AttachmentOverride) {
  const base = `/api/projects/${pid}/cosmetics/${c.id}`;
  return {
    id: c.id, sourceZip: c.sourceZip, sourceSha256: c.sourceSha256, metadata: { ...c.metadata, raw: c.metadata.raw }, files: c.files,
    content: c.content, classification: c.classification, attachment: c.attachment, override: override ?? null, diagnostics: c.diagnostics,
    primaryModelId: c.primaryModelId, slimModelId: c.slimModelId,
    textures: c.textures.map(({ png, ...t }) => { void png; return { ...t, url: `${base}/textures/${t.id}.png` }; }),
    models: c.models, animations: c.animations, iconUrl: `${base}/icon.png`,
  };
}

function summary(pid: string, c: PersonaCosmetic) {
  return {
    id: c.id, name: c.metadata.displayName, officialTitle: c.metadata.officialTitle, pieceType: c.metadata.pieceType, sourceZip: c.sourceZip,
    content: c.content, category: c.classification.category, confidence: c.classification.confidence,
    models: c.models.length, textures: c.textures.length, animations: c.animations.length,
    animated: c.textures.some((t) => t.frameCount > 1), reconstructed: c.models.some((m) => m.provenance === 'reconstructed' || m.bones.some((b) => b.provenance === 'reconstructed')),
    errors: c.diagnostics.filter((d) => d.level === 'error').length, warnings: c.diagnostics.filter((d) => d.level === 'warning').length,
    iconUrl: `/api/projects/${pid}/cosmetics/${c.id}/icon.png`,
  };
}

const num = (v: unknown, d: number) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const optNum = (v: unknown) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));

app.setErrorHandler((err: any, _req, reply) => {
  const code = err.statusCode ?? (err instanceof UnsupportedTargetError ? 422 : err instanceof NotFoundError ? 404 : 500);
  if (code >= 500) app.log.error(err);
  reply.code(code).send({ error: err.message });
});

app.get('/api/health', async () => ({ ok: true }));
app.get('/api/plugins', async () => Object.values(PLUGINS));
app.get('/api/versions', async () => ({ minecraft: MC_VERSIONS }));

app.get('/api/projects', async () => {
  const list = await store.list();
  return list.map((p) => ({ id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt, cosmetics: Object.keys(p.sources).length, exports: p.exports.length }));
});
app.post<{ Body: { name?: string } }>('/api/projects', async (req) => {
  const p = await store.create(req.body?.name ?? '');
  return { id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt, cosmetics: 0, exports: 0 };
});
app.get<{ Params: { pid: string } }>('/api/projects/:pid', async (req) => {
  const p = await store.get(req.params.pid);
  const cos = await store.cosmetics(p.id);
  return { ...p, cosmetics: [...cos.values()].map((c) => summary(p.id, c)).sort((a, b) => a.name.localeCompare(b.name)) };
});
app.delete<{ Params: { pid: string } }>('/api/projects/:pid', async (req) => { await store.remove(req.params.pid); return { ok: true }; });

app.post<{ Params: { pid: string } }>('/api/projects/:pid/uploads', async (req) => {
  const p = await store.get(req.params.pid);
  const added: ReturnType<typeof summary>[] = [];
  const errors: Array<{ file: string; error: string }> = [];
  for await (const part of req.parts()) {
    if (part.type !== 'file') continue;
    const name = part.filename || 'upload.zip';
    try {
      const buf = new Uint8Array(await part.toBuffer());
      const r = await inspectUpload(buf, name, Object.keys(p.sources));
      for (const c of r.cosmetics) {
        await store.addCosmetic(p, c, r.sources.get(c.id)!);
        added.push(summary(p.id, c));
      }
      for (const e of r.errors) errors.push({ file: e.file === name ? name : `${name} › ${e.file}`, error: e.error });
      if (r.cosmetics.length) store.log(p, `Uploaded ${name}: ${r.cosmetics.length} cosmetic(s)`);
    } catch (e) {
      errors.push({ file: name, error: (e as Error).message });
    }
  }
  await store.save(p);
  return { added, errors };
});

app.get<{ Params: { pid: string; cid: string } }>('/api/projects/:pid/cosmetics/:cid', async (req) => {
  const p = await store.get(req.params.pid);
  return dto(p.id, await store.cosmetic(p.id, req.params.cid), p.overrides[req.params.cid]);
});
app.delete<{ Params: { pid: string; cid: string } }>('/api/projects/:pid/cosmetics/:cid', async (req) => { await store.removeCosmetic(req.params.pid, req.params.cid); return { ok: true }; });

app.get<{ Params: { pid: string; cid: string; tid: string } }>('/api/projects/:pid/cosmetics/:cid/textures/:tid', async (req, reply) => {
  const c = await store.cosmetic(req.params.pid, req.params.cid);
  const id = req.params.tid.replace(/\.png$/, '');
  const t = c.textures.find((x) => x.id === id);
  if (!t) return reply.code(404).send({ error: 'texture not found' });
  return reply.type('image/png').header('cache-control', 'private, max-age=300').send(Buffer.from(t.png));
});

interface IconQuery { size?: string; yaw?: string; pitch?: string; frame?: string; ambient?: string; diffuse?: string; lx?: string; ly?: string; lz?: string; padding?: string; view?: string; slim?: string; time?: string }
const iconCache = new Map<string, Buffer>();

app.get<{ Params: { pid: string; cid: string }; Querystring: IconQuery }>('/api/projects/:pid/cosmetics/:cid/icon.png', async (req, reply) => {
  const p = await store.get(req.params.pid);
  const c = await store.cosmetic(p.id, req.params.cid);
  const q = req.query;
  const ov = p.overrides[c.id];
  const key = `${p.id}/${c.id}/${c.sourceSha256}/${JSON.stringify(q)}/${q.view === 'player' ? JSON.stringify(ov ?? null) : ''}`;
  let png = iconCache.get(key);
  if (!png) {
    const light: Vec3 | undefined = q.lx !== undefined || q.ly !== undefined || q.lz !== undefined ? [num(q.lx, -0.4), num(q.ly, -0.8), num(q.lz, 0.45)] : undefined;
    const opts = {
      size: Math.min(1024, Math.max(16, num(q.size, 128))), yaw: optNum(q.yaw), pitch: optNum(q.pitch), frame: optNum(q.frame),
      ambient: optNum(q.ambient), diffuse: optNum(q.diffuse), padding: optNum(q.padding), light,
    };
    const clean = Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined));
    const time = optNum(q.time);
    const model = c.models.find((m) => m.identifier === c.primaryModelId);
    let bytes: Uint8Array;
    if (c.classification.category === 'emote') bytes = renderEmoteIcon(c, clean, time, q.slim === '1');
    else if (q.view === 'player') bytes = renderOnPlayer(c, clean, { slim: q.slim === '1', override: ov, time });
    else if (model && Object.keys(q).some((k) => k !== 'size')) bytes = renderIcon(model, c.textures, clean);
    else bytes = iconFor(c, clean);
    png = Buffer.from(bytes);
    if (iconCache.size > 600) iconCache.delete(iconCache.keys().next().value!);
    iconCache.set(key, png);
  }
  return reply.type('image/png').header('cache-control', 'private, max-age=30').send(png);
});

app.put<{ Params: { pid: string; cid: string }; Body: AttachmentOverride | null }>('/api/projects/:pid/cosmetics/:cid/attachment', async (req, reply) => {
  const p = await store.get(req.params.pid);
  const c = await store.cosmetic(p.id, req.params.cid);
  const b = req.body;
  if (b === null || b === undefined || Object.keys(b).length === 0) {
    delete p.overrides[c.id];
    store.log(p, `Attachment reset: ${c.metadata.displayName}`);
  } else {
    const v3 = (v: unknown): Vec3 | undefined => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1000) ? (v as Vec3) : undefined);
    const ov: AttachmentOverride = {};
    if (b.offset !== undefined) { ov.offset = v3(b.offset); if (!ov.offset) return reply.code(400).send({ error: 'offset must be [x, y, z]' }); }
    if (b.rotation !== undefined) { ov.rotation = v3(b.rotation); if (!ov.rotation) return reply.code(400).send({ error: 'rotation must be [x, y, z]' }); }
    if (b.scale !== undefined) { if (typeof b.scale !== 'number' || !(b.scale > 0 && b.scale <= 16)) return reply.code(400).send({ error: 'scale must be a number in (0, 16]' }); ov.scale = b.scale; }
    p.overrides[c.id] = ov;
    store.log(p, `Attachment edited: ${c.metadata.displayName}`);
  }
  await store.save(p);
  return { override: p.overrides[c.id] ?? null };
});

app.get<{ Params: { pid: string; cid: string } }>('/api/projects/:pid/cosmetics/:cid/bbmodel', async (req, reply) => {
  const c = await store.cosmetic(req.params.pid, req.params.cid);
  return reply.type('application/json').header('content-disposition', `attachment; filename="${c.id}.bbmodel"`).send(buildBbmodel(c));
});
app.get<{ Params: { pid: string; cid: string } }>('/api/projects/:pid/cosmetics/:cid/source.zip', async (req, reply) => {
  const c = await store.cosmetic(req.params.pid, req.params.cid);
  const buf = await readFile(store.sourcePath(req.params.pid, c.id));
  return reply.type('application/zip').header('content-disposition', `attachment; filename="${c.id}.persona.zip"`).send(buf);
});

app.get<{ Params: { pid: string; cid: string }; Querystring: { mc?: string; namespace?: string } }>('/api/projects/:pid/cosmetics/:cid/java', async (req, reply) => {
  const p = await store.get(req.params.pid);
  const c = await store.cosmetic(p.id, req.params.cid);
  const mc = req.query.mc ?? '1.21.4';
  if (!/^\d+(\.\d+){1,2}$/.test(mc)) return reply.code(400).send({ error: 'mc must be a Minecraft version' });
  const ns = /^[a-z0-9_]{1,32}$/.test(req.query.namespace ?? '') ? req.query.namespace! : 'persona';
  // Multi-zone pieces convert into several wearable parts (hood + top + legs); report them all.
  const parts = convertCosmeticParts(c, { mcVersion: mc, namespace: ns, overrides: p.overrides });
  const conv = parts.find((x) => x.itemId === c.id) ?? parts[0];
  const strip = (r: typeof conv.wearable) => r && { model: r.model, stats: r.stats, diagnostics: r.diagnostics };
  return {
    mcVersion: mc, rotationMode: rotationModeFor(mc), wearMode: conv.wearMode, category: conv.cosmetic.classification.category, unwornParts: conv.unwornParts, wearable: strip(conv.wearable), display: strip(conv.display),
    diagnostics: conv.diagnostics, textures: conv.textures.map((t) => ({ path: t.path, mcmeta: t.mcmeta ?? null })),
    emote: conv.emote ? { frameCount: conv.emote.frameCount, warnings: conv.emote.warnings } : null,
    equipment: conv.equipment ? {
      slot: conv.equipment.piece.slot,
      fromTexture: conv.equipment.piece.fromTexture,
      fromGeometry: conv.equipment.piece.fromGeometry,
      animated: conv.equipment.piece.animated,
      frameCount: conv.equipment.piece.frameCount,
      assetId: conv.equipment.assetId,
      hasHumanoid: !!conv.equipment.piece.humanoid,
      hasLeggings: !!conv.equipment.piece.humanoidLeggings,
    } : null,
    parts: parts.map((x) => ({
      itemId: x.itemId, name: x.cosmetic.metadata.displayName, wearMode: x.wearMode,
      slot: x.equipment?.piece.slot ?? null,
      companionOf: x.companionOf ?? null,
      diagnostics: x.diagnostics,
      equipment: x.equipment ? { hasHumanoid: !!x.equipment.piece.humanoid, hasLeggings: !!x.equipment.piece.humanoidLeggings, animated: x.equipment.piece.animated, frameCount: x.equipment.piece.frameCount } : null,
    })),
  };
});

/** Sampled world transforms of the persona rig (row-major 3x3 rotation + pivot translation) for animation previews. */
app.get<{ Params: { pid: string; cid: string; aname: string }; Querystring: { fps?: string } }>('/api/projects/:pid/cosmetics/:cid/animations/:aname/pose', async (req, reply) => {
  const c = await store.cosmetic(req.params.pid, req.params.cid);
  const a = c.animations.find((x) => x.name === req.params.aname);
  if (!a) return reply.code(404).send({ error: 'animation not found' });
  const fps = Math.min(60, Math.max(1, num(req.query.fps, 20)));
  const n = Math.floor(a.length * fps + 1e-6) + 1;
  const frames = Array.from({ length: n }, (_, i) => {
    const pose = poseAt(a, Math.min(i / fps, a.length));
    return Object.fromEntries(PERSONA_RIG.map((b) => { const t = pose.get(b.name)!; return [b.name, { r: t.r, t: t.t, s: t.s }]; }));
  });
  return { name: a.name, length: a.length, loop: a.loop, fps, rig: PERSONA_RIG, frames };
});

// ---------------- export jobs ----------------
const queue: Array<() => Promise<void>> = [];
let running = false;
async function pump() {
  if (running) return;
  running = true;
  while (queue.length) await queue.shift()!().catch((e) => app.log.error(e));
  running = false;
}

interface ExportBody { plugin: PluginId; pluginVersion?: string; mcVersion: string; namespace: string; frameTime?: number; flatIcon?: boolean; cosmeticIds?: string[]; allowUnverifiedVersion?: boolean }

app.post<{ Params: { pid: string }; Body: ExportBody }>('/api/projects/:pid/exports', async (req, reply) => {
  const p = await store.get(req.params.pid);
  const b = req.body ?? ({} as ExportBody);
  if (!PLUGINS[b.plugin]) return reply.code(400).send({ error: 'unknown plugin' });
  const target = { plugin: b.plugin, pluginVersion: String(b.pluginVersion || PLUGINS[b.plugin].versions[0]), mcVersion: String(b.mcVersion ?? '1.21.4'), namespace: String(b.namespace ?? 'persona'), flatIcon: b.flatIcon !== false };
  checkTarget(target, b.allowUnverifiedVersion === true); // throws 422 before queueing
  // Unset frame time = "auto": each texture keeps the frame time its source declared (Java .mcmeta), else 2 ticks.
  const frameTime = b.frameTime === undefined || b.frameTime === null ? undefined : Math.min(200, Math.max(1, Math.round(num(b.frameTime, 2))));
  const all = await store.cosmetics(p.id);
  const ids = Array.isArray(b.cosmeticIds) && b.cosmeticIds.length ? b.cosmeticIds.filter((id) => all.has(id)) : [...all.keys()];
  if (!ids.length) return reply.code(400).send({ error: 'The project has no cosmetics to export' });
  const rec: ExportRecord = { id: randomUUID().replace(/-/g, '').slice(0, 8), createdAt: new Date().toISOString(), ...target, cosmeticIds: ids, status: 'queued', progress: 0 };
  p.exports.unshift(rec);
  await store.save(p);
  queue.push(async () => {
    const update = async (patch: Partial<ExportRecord>, event?: string) => {
      const cur = await store.get(p.id);
      const r = cur.exports.find((e) => e.id === rec.id);
      if (!r) return;
      Object.assign(r, patch);
      if (event) store.log(cur, event);
      await store.save(cur);
    };
    try {
      await update({ status: 'running', progress: 0.01 });
      const cur = await store.get(p.id);
      const cosmetics = ids.map((id) => all.get(id)).filter((c): c is PersonaCosmetic => !!c);
      let last = 0;
      const pkg = await buildPackage(cosmetics, {
        ...target, frameTime, overrides: cur.overrides, allowUnverifiedVersion: b.allowUnverifiedVersion === true,
        onProgress: async (f) => { if (f - last >= 0.1) { last = f; await update({ progress: Math.round(f * 100) / 100 }); } await new Promise((r) => setImmediate(r)); },
      });
      await writeFile(store.exportPath(p.id, rec.id, 'zip'), pkg.zip);
      await writeFile(store.exportPath(p.id, rec.id, 'json'), JSON.stringify({ reports: pkg.export.reports, validation: pkg.validation, instructions: pkg.export.instructions }));
      const counts: Record<string, number> = {};
      for (const r of pkg.export.reports) counts[r.status] = (counts[r.status] ?? 0) + 1;
      const errors = pkg.validation.issues.filter((i) => i.level === 'error').length;
      await update(
        { status: 'done', progress: 1, summary: { counts, validation: { ok: pkg.validation.ok, summary: pkg.validation.summary, errors, warnings: pkg.validation.issues.length - errors } } },
        `Exported ${cosmetics.length} cosmetic(s) for ${PLUGINS[target.plugin].name} ${target.pluginVersion} (Minecraft ${target.mcVersion})`,
      );
    } catch (e) {
      app.log.error(e);
      await update({ status: 'failed', error: (e as Error).message }, `Export for ${PLUGINS[target.plugin].name} failed: ${(e as Error).message}`);
    }
  });
  void pump();
  return rec;
});

app.get<{ Params: { pid: string; eid: string } }>('/api/projects/:pid/exports/:eid', async (req, reply) => {
  const p = await store.get(req.params.pid);
  const rec = p.exports.find((e) => e.id === req.params.eid);
  if (!rec) return reply.code(404).send({ error: 'export not found' });
  const rp = store.exportPath(p.id, rec.id, 'json');
  return { ...rec, report: rec.status === 'done' && existsSync(rp) ? JSON.parse(await readFile(rp, 'utf8')) : undefined };
});

app.get<{ Params: { pid: string; eid: string } }>('/api/projects/:pid/exports/:eid/download', async (req, reply) => {
  const p = await store.get(req.params.pid);
  const rec = p.exports.find((e) => e.id === req.params.eid);
  if (!rec || rec.status !== 'done' || !store.hasExport(p.id, rec.id)) return reply.code(404).send({ error: 'export not ready' });
  const name = `${p.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'persona'}-${rec.plugin}-${rec.mcVersion}.zip`;
  return reply.type('application/zip').header('content-disposition', `attachment; filename="${name}"`).send(await readFile(store.exportPath(p.id, rec.id, 'zip')));
});

// Exports that were in flight when the server stopped can never finish.
for (const p of await store.list()) {
  let dirty = false;
  for (const e of p.exports) if (e.status === 'queued' || e.status === 'running') { e.status = 'failed'; e.error = 'Interrupted by a server restart'; dirty = true; }
  if (dirty) await store.save(p, false);
}

if (existsSync(resolve(WEB, 'index.html'))) {
  // wildcard: true resolves files per request, so a rebuilt dist is picked up without a server restart.
  await app.register(fastifyStatic, { root: WEB, wildcard: true });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not found' });
    return reply.sendFile('index.html');
  });
} else {
  app.log.warn(`Web build not found at ${WEB}; serving the API only (run "npm run build")`);
}

const port = Number(process.env.PORT ?? 8787);
await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });

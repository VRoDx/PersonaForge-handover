#!/usr/bin/env node
// Opens generated .bbmodel files in the real Blockbench web build (headless Chrome), checks the loaded
// project against the file, re-saves with Codecs.project.compile() and reopens it (round trip).
// Env: BB_URL (default http://127.0.0.1:8931/index.html), DIR, CHROME_PATH, SHARD/SHARDS, REPORT, SHOTS (dir),
//      SHOT_FILES (comma list of file basenames to screenshot), PAGE_EVERY (files per page, default 10).
import { chromium } from 'playwright-core';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const BB_URL = process.env.BB_URL || 'http://127.0.0.1:8931/index.html';
const DIR = process.env.DIR || '/tmp/out/pk/1.21.4/itemsadder/_persona_studio';
const CHROME = process.env.CHROME_PATH || '/usr/local/bin/google-chrome';
const SHARD = Number(process.env.SHARD || 0), SHARDS = Number(process.env.SHARDS || 1);
const PAGE_EVERY = Number(process.env.PAGE_EVERY || 10);
const SHOTS = process.env.SHOTS || '';
const SHOT_FILES = new Set((process.env.SHOT_FILES || 'cauldron_hat.bbmodel,rgb_wings.java.bbmodel,avatar_state.bbmodel').split(','));

function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.bbmodel') ? [p] : [];
  });
}
const files = walk(DIR).sort().filter((_, i) => i % SHARDS === SHARD);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// Runs inside the page. Returns { errors: string[], stats }.
async function inPage({ text, name, shot }) {
  const errors = [];
  const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) errors.push(`${what}: file=${JSON.stringify(a)} blockbench=${JSON.stringify(b)}`); };
  const near = (a, b, what) => {
    const A = a ?? [], B = b ?? [];
    if (A.length !== B.length || A.some((v, i) => Math.abs(v - B[i]) > 1e-4)) errors.push(`${what}: file=${JSON.stringify(a)} blockbench=${JSON.stringify(b)}`);
  };
  const doc = JSON.parse(text);
  const wrap = (v) => ((v % 360) + 360) % 360;
  const expected = () => {
    let kf = 0;
    for (const a of doc.animations || []) for (const an of Object.values(a.animators || {})) kf += (an.keyframes || []).length;
    return {
      cubes: (doc.elements || []).filter((e) => (e.type || 'cube') === 'cube').length,
      groups: (doc.groups || []).length,
      textures: (doc.textures || []).length,
      animations: (doc.animations || []).length,
      keyframes: kf,
    };
  };
  const actual = () => {
    let kf = 0;
    for (const a of Animation.all) for (const an of Object.values(a.animators)) kf += an.keyframes.length;
    return { cubes: Cube.all.length, groups: Group.all.length, textures: Texture.all.length, animations: Animation.all.length, keyframes: kf };
  };
  const waitTextures = async () => {
    const t0 = Date.now();
    while (Date.now() - t0 < 10000 && !Texture.all.every((t) => t.img && t.img.complete && t.img.naturalWidth > 0)) await new Promise((r) => setTimeout(r, 100));
  };
  const compareCounts = (label) => {
    const e = expected(), a = actual();
    for (const k of Object.keys(e)) if (e[k] !== a[k]) errors.push(`${label} count ${k}: file=${e[k]} blockbench=${a[k]}`);
    return a;
  };

  const expectedFormat = doc.meta.model_format || 'free';
  await Codecs.project.load(JSON.parse(text), { path: name, name, no_file: true });
  await waitTextures();
  if (typeof Project !== 'object' || !Project) { errors.push('Project missing'); return { errors }; }
  if (Format.id !== expectedFormat) errors.push(`format: file=${expectedFormat} blockbench=${Format.id}`);
  const stats = compareCounts('load');

  // textures
  (doc.textures || []).forEach((ft, i) => {
    const t = Texture.all[i];
    if (!t) return;
    if (!(t.img && t.img.naturalWidth > 0)) errors.push(`texture ${i} not decoded`);
    if (t.width !== ft.width || t.height !== ft.height) errors.push(`texture ${i} size: file=${ft.width}x${ft.height} blockbench=${t.width}x${t.height}`);
    if (t.uv_width !== ft.uv_width || t.uv_height !== ft.uv_height) errors.push(`texture ${i} uv size: file=${ft.uv_width}x${ft.uv_height} blockbench=${t.uv_width}x${t.uv_height}`);
  });

  // cubes: first, middle, last (matched by uuid)
  const els = (doc.elements || []).filter((e) => (e.type || 'cube') === 'cube');
  const picks = [...new Set([0, Math.floor(els.length / 2), els.length - 1])].filter((i) => i >= 0 && els[i]);
  for (const i of picks) {
    const fe = els[i];
    const c = Cube.all.find((x) => x.uuid === fe.uuid);
    if (!c) { errors.push(`cube ${fe.name} (${fe.uuid}) not found`); continue; }
    near(fe.from, c.from, `cube ${fe.name} from`);
    near(fe.to, c.to, `cube ${fe.name} to`);
    near(fe.origin, c.origin, `cube ${fe.name} origin`);
    near(fe.rotation ?? [0, 0, 0], c.rotation, `cube ${fe.name} rotation`);
    if ((fe.inflate ?? 0) !== c.inflate) errors.push(`cube ${fe.name} inflate: file=${fe.inflate} blockbench=${c.inflate}`);
    const face = Object.keys(fe.faces).find((f) => typeof fe.faces[f].texture === 'number');
    if (face) {
      near(fe.faces[face].uv, c.faces[face].uv, `cube ${fe.name} ${face} uv`);
      const tex = c.faces[face].texture;
      const ti = Texture.all.findIndex((t) => t.uuid === tex || t === tex);
      if (ti !== fe.faces[face].texture && !(typeof tex === 'string' && Texture.all[fe.faces[face].texture]?.uuid === tex)) errors.push(`cube ${fe.name} ${face} texture index: file=${fe.faces[face].texture} blockbench=${ti}`);
    }
  }
  // every cube must be present (by uuid)
  const have = new Set(Cube.all.map((c) => c.uuid));
  const missing = els.filter((e) => !have.has(e.uuid)).length;
  if (missing) errors.push(`${missing} cubes missing by uuid`);

  // Blockbench treats face.texture === null as "no face" (not rendered); false means untextured but visible.
  const invisible = Cube.all.filter((c) => Object.values(c.faces).every((f) => f.texture === null)).map((c) => c.name);
  if (invisible.length) errors.push(`${invisible.length} cube(s) have no renderable face (all faces texture=null): ${invisible.slice(0, 6).join(', ')}`);

  // display settings (java_block)
  if (doc.display) {
    for (const [slot, fd] of Object.entries(doc.display)) {
      const ds = Project.display_settings[slot];
      if (!ds) { errors.push(`display.${slot} missing`); continue; }
      near(fd.translation ?? [0, 0, 0], ds.translation, `display.${slot}.translation`);
      near(fd.scale ?? [1, 1, 1], ds.scale, `display.${slot}.scale`);
      near((fd.rotation ?? [0, 0, 0]).map(wrap), ds.rotation.map(wrap), `display.${slot}.rotation (mod 360)`);
    }
    if (!Project.display_settings.gui && doc.display.gui) errors.push('display.gui missing');
  }

  // screenshot setup
  if (shot) {
    if (Animation.all.length && Modes.options.animate) {
      Modes.options.animate.select();
      Animation.all[0].select();
      Timeline.setTime?.(Math.min(0.5, Animation.all[0].length / 2));
    } else {
      Modes.options.edit?.select();
    }
    try {
      const box = new THREE.Box3();
      Cube.all.forEach((c) => c.mesh && box.expandByObject(c.mesh));
      const ctr = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const d = Math.max(size.x, size.y, size.z, 8) * 1.8;
      main_preview.controls.target.copy(ctr);
      main_preview.camera.position.set(ctr.x + d * 0.7, ctr.y + d * 0.5, ctr.z - d * 0.9);
      main_preview.controls.update();
      main_preview.render();
    } catch (e) { errors.push('screenshot framing failed: ' + e.message); }
    await new Promise((r) => setTimeout(r, 1500));
    return { errors, stats, ready: true };
  }
  return { errors, stats, ready: false, phase: 'check' };
}

async function roundTrip({ name, expectedFormat, exp, afterShot }) {
  const errors = [];
  const compiled = Codecs.project.compile();
  if (typeof compiled !== 'string') { errors.push('compile() did not return a string'); return { errors }; }
  await Project.close(true);
  const doc = JSON.parse(compiled);
  await Codecs.project.load(doc, { path: name, name, no_file: true });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !Texture.all.every((t) => t.img && t.img.complete && t.img.naturalWidth > 0)) await new Promise((r) => setTimeout(r, 100));
  let kf = 0;
  for (const a of Animation.all) for (const an of Object.values(a.animators)) kf += an.keyframes.length;
  const a = { cubes: Cube.all.length, groups: Group.all.length, textures: Texture.all.length, animations: Animation.all.length, keyframes: kf };
  for (const k of Object.keys(exp)) if (exp[k] !== a[k]) errors.push(`round-trip count ${k}: first-load=${exp[k]} reopened=${a[k]}`);
  if (Format.id !== expectedFormat) errors.push(`round-trip format: ${expectedFormat} -> ${Format.id}`);
  if (!Texture.all.every((t) => t.img && t.img.naturalWidth > 0)) errors.push('round-trip texture not decoded');
  const j2 = JSON.parse(Codecs.project.compile());
  if ((j2.elements || []).length !== (doc.elements || []).length) errors.push('round-trip second compile element count differs');
  await Project.close(true);
  return { errors, size: compiled.length };
}

async function newPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  page.__errs = [];
  page.on('pageerror', (e) => page.__errs.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource/.test(t)) page.__warns = [...(page.__warns || []), t];
    else page.__errs.push(`console.error: ${t}`);
  });
  await page.goto(BB_URL, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.Codecs && window.Codecs.project && window.Blockbench && window.Cube && window.Texture && window.Animation, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  page.__errs.length = 0; // boot noise is not part of the file checks
  return page;
}

const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = [];
let page = null, version = '';
for (let i = 0; i < files.length; i++) {
  if (!page || i % PAGE_EVERY === 0) {
    if (page) await page.context().close();
    page = await newPage(browser);
    version = await page.evaluate(() => Blockbench.version);
  }
  const file = files[i], base = basename(file);
  const text = readFileSync(file, 'utf8');
  const doc = JSON.parse(text);
  const shot = !!SHOTS && SHOT_FILES.has(base);
  const r = { file, name: base, format: doc.meta.model_format || 'free', errors: [] };
  const t0 = Date.now();
  try {
    page.__errs.length = 0;
    const res = await page.evaluate(inPage, { text, name: base, shot });
    r.errors.push(...res.errors);
    r.stats = res.stats;
    if (shot && res.ready) {
      const p = join(SHOTS, base.replace(/\.bbmodel$/, '') + '.png');
      await page.screenshot({ path: p });
      r.screenshot = p;
    }
    if (res.stats) {
      const rt = await page.evaluate(roundTrip, { name: base, expectedFormat: r.format, exp: res.stats });
      r.errors.push(...rt.errors);
      r.roundTripBytes = rt.size;
      r.roundTripped = rt.errors.length === 0;
    }
  } catch (e) {
    r.errors.push(`exception: ${String(e.message).split('\n')[0]}`);
    // recover the page after an exception
    try { await page.context().close(); } catch {}
    page = await newPage(browser);
  }
  r.errors.push(...page.__errs.splice(0));
  r.ms = Date.now() - t0;
  results.push(r);
  const s = r.stats || {};
  console.log(`${r.errors.length ? 'FAIL' : 'ok  '} ${base} [${r.format}] cubes=${s.cubes} groups=${s.groups} tex=${s.textures} anim=${s.animations} kf=${s.keyframes} ${r.ms}ms${r.errors.length ? '\n     ' + r.errors.slice(0, 8).join('\n     ') : ''}`);
}
await browser.close();

const sum = (k) => results.reduce((a, r) => a + (r.stats?.[k] ?? 0), 0);
const summary = {
  blockbench: version, files: results.length, opened: results.filter((r) => r.stats).length, roundTripped: results.filter((r) => r.roundTripped).length,
  failed: results.filter((r) => r.errors.length).length, cubes: sum('cubes'), groups: sum('groups'), textures: sum('textures'), animations: sum('animations'), keyframes: sum('keyframes'),
};
console.log('SUMMARY ' + JSON.stringify(summary));
if (process.env.REPORT) writeFileSync(process.env.REPORT, JSON.stringify({ summary, results }, null, 1));
process.exit(summary.failed ? 1 : 0);

/**
 * Full end-to-end verification of Persona Studio against the live server.
 * Creates a project, uploads a synthetic persona bundle (hat + emote),
 * checks inspection/classification/icons/conversion, then runs export jobs
 * for all five plugins and downloads + verifies each package ZIP.
 */
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { syntheticBundle, syntheticJavaPack, syntheticPants, syntheticShirt, syntheticWing } from '/home/z/my-project/persona-studio/packages/engine/test/helpers.js';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8787';
const OUT = '/home/z/my-project/scripts/e2e-out';
mkdirSync(OUT, { recursive: true });

let failures = 0;
const ok = (cond: boolean, label: string, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures++;
};

async function j(method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  try { return { status: res.status, data: JSON.parse(text) }; } catch { return { status: res.status, data: text }; }
}

// ---------- 1. health ----------
const health = await j('GET', '/api/health');
ok(health.status === 200 && health.data.ok === true, 'GET /api/health');

const plugins = await j('GET', '/api/plugins');
ok(plugins.status === 200 && Array.isArray(plugins.data) && plugins.data.length === 5, 'GET /api/plugins (5 plugins)', plugins.data.map((p: any) => p.id).join(', '));

// ---------- 2. create project ----------
const proj = await j('POST', '/api/projects', { name: 'E2E Verify' });
ok(proj.status === 200 && !!proj.data.id, 'POST /api/projects', `id=${proj.data.id}`);
const pid = proj.data.id;

// ---------- 3. upload synthetic bundle ----------
const zipBytes = await syntheticBundle();
writeFileSync(`${OUT}/bundle.zip`, zipBytes);
const wingBytes = await syntheticWing();
writeFileSync(`${OUT}/wing.zip`, wingBytes);
const pantsBytes = await syntheticPants();
writeFileSync(`${OUT}/pants.zip`, pantsBytes);
const shirtBytes = await syntheticShirt();
writeFileSync(`${OUT}/shirt.zip`, shirtBytes);
const form = new FormData();
form.append('file', new Blob([zipBytes]), 'bundle.zip');
form.append('file', new Blob([wingBytes]), 'wing.zip');
form.append('file', new Blob([pantsBytes]), 'pants.zip');
form.append('file', new Blob([shirtBytes]), 'shirt.zip');
const up = await fetch(`${BASE}/api/projects/${pid}/uploads`, { method: 'POST', body: form });
const upData = await up.json();
ok(up.status === 200 && upData.added.length === 6 && upData.errors.length === 0, 'POST uploads (hat + cap + wing + emote + pants + shirt)', `added=${upData.added.length} errors=${JSON.stringify(upData.errors)}`);

const projFull = await j('GET', `/api/projects/${pid}`);
const hat = projFull.data.cosmetics.find((c: any) => c.pieceType !== 'persona_emote' && c.category === 'head');
const emote = projFull.data.cosmetics.find((c: any) => c.pieceType === 'persona_emote');
const wing = projFull.data.cosmetics.find((c: any) => c.category === 'back');
ok(!!hat && hat.category === 'head', 'Hat classified as head', hat ? `${hat.name} / ${hat.category} / conf=${hat.confidence}` : 'missing');
ok(!!emote && emote.category === 'emote', 'Emote classified as emote', emote ? `${emote.name} / ${emote.category}` : 'missing');
ok(!!wing, 'Wing classified as back', wing ? `${wing.name} / ${wing.category}` : 'missing');
ok(hat.models > 0 && hat.textures > 0, 'Hat has models + textures', `models=${hat.models} textures=${hat.textures} animated=${hat.animated}`);

const cid = hat.id, eid = emote.id, wid = wing?.id;

// ---------- 3b. wing attachment lift + animated texture ----------
const wingDetail = await j('GET', `/api/projects/${pid}/cosmetics/${wid}`);
ok(wingDetail.status === 200 && wingDetail.data.attachment?.offset?.[1] > 0, 'Wing auto-lifted to the upper back', `offset=${JSON.stringify(wingDetail.data.attachment?.offset)}`);
ok(wingDetail.data.textures.some((t: any) => t.frameCount > 1), 'Wing texture is animated', `${wingDetail.data.textures.map((t: any) => t.frameCount).join(',')} frames`);
const wingJava = await j('GET', `/api/projects/${pid}/cosmetics/${wid}/java?mc=1.21.11`);
ok(wingJava.status === 200 && wingJava.data.wearable && wingJava.data.wearMode === 'head_slot', 'Wing converts to head-slot wearable (back piece behind torso)');

// ---------- limb pieces: worn on their own armour slots via baked equipment layers ----------
const projLimb = await j('GET', `/api/projects/${pid}`);
const pants = projLimb.data.cosmetics.find((c: any) => c.pieceType === 'persona_bottom');
const shirt = projLimb.data.cosmetics.find((c: any) => c.pieceType === 'persona_top');
ok(!!pants && !!shirt, 'Pants and shirt uploaded and classified', `${pants?.category} / ${shirt?.category}`);
const pantsJava = await j('GET', `/api/projects/${pid}/cosmetics/${pants.id}/java?mc=1.21.4`);
ok(pantsJava.status === 200 && pantsJava.data.wearMode === 'limb_slot', 'Pants convert to a limb-slot wearable', `wearMode=${pantsJava.data.wearMode}`);
ok(pantsJava.data.equipment?.slot === 'legs', 'Pants equipment targets the legs slot', JSON.stringify(pantsJava.data.equipment));
ok(pantsJava.data.equipment?.hasLeggings, 'Pants ship a humanoid_leggings armour sheet');
const shirtJava = await j('GET', `/api/projects/${pid}/cosmetics/${shirt.id}/java?mc=1.21.4`);
ok(shirtJava.status === 200 && shirtJava.data.wearMode === 'limb_slot', 'Texture-only shirt converts to a limb-slot wearable', `wearMode=${shirtJava.data.wearMode}`);
ok(shirtJava.data.equipment?.slot === 'chest' && shirtJava.data.equipment?.hasHumanoid, 'Shirt equipment targets the chest slot with a humanoid sheet', JSON.stringify(shirtJava.data.equipment));
// back pieces must sit behind the torso: display.head carries a positive model-space z (toward the back)
{
  const head = wingJava.data.wearable.model.display.head;
  ok(head && head.translation && head.translation[2] > 0, 'Wing display.head pushes the model behind the torso', `translation=${JSON.stringify(head?.translation)}`);
}

// ---------- 4. cosmetic detail, texture, icon ----------
const detail = await j('GET', `/api/projects/${pid}/cosmetics/${cid}`);
ok(detail.status === 200 && detail.data.textures.length > 0 && detail.data.textures[0].url, 'GET cosmetic detail with texture URLs');

const texRes = await fetch(BASE + detail.data.textures[0].url);
ok(texRes.status === 200 && texRes.headers.get('content-type') === 'image/png' && (await texRes.arrayBuffer()).byteLength > 100, 'GET texture png');

for (const [label, url] of [['icon.png', `/api/projects/${pid}/cosmetics/${cid}/icon.png`], ['icon view=player', `/api/projects/${pid}/cosmetics/${cid}/icon.png?view=player`]] as const) {
  const r = await fetch(BASE + url);
  const buf = await r.arrayBuffer();
  ok(r.status === 200 && buf.byteLength > 500, `GET ${label}`, `${buf.byteLength} bytes`);
}

// ---------- 5. java conversion ----------
const conv = await j('GET', `/api/projects/${pid}/cosmetics/${cid}/java?mc=1.21.11`);
ok(conv.status === 200 && conv.data.mcVersion === '1.21.11' && conv.data.rotationMode, 'GET java conversion (1.21.11)', `rotationMode=${JSON.stringify(conv.data.rotationMode)} wearMode=${conv.data.wearMode}`);
ok(conv.data.wearable && conv.data.wearable.model, 'Hat has wearable Java model');
const conv4 = await j('GET', `/api/projects/${pid}/cosmetics/${cid}/java?mc=1.21.4`);
ok(conv4.status === 200 && conv4.data.rotationMode && conv4.data.wearable, 'GET java conversion (1.21.4)');

// ---------- 6. attachment override ----------
const ov = await j('PUT', `/api/projects/${pid}/cosmetics/${cid}/attachment`, { offset: [0, 0.5, 0], rotation: [0, 45, 0], scale: 1.2 });
ok(ov.status === 200 && ov.data.override && ov.data.override.scale === 1.2, 'PUT attachment override');
const ovReset = await j('PUT', `/api/projects/${pid}/cosmetics/${cid}/attachment`, null);
ok(ovReset.status === 200 && ovReset.data.override === null, 'PUT attachment reset');

// ---------- 7. bbmodel + source ----------
const bb = await fetch(`${BASE}/api/projects/${pid}/cosmetics/${cid}/bbmodel`);
const bbJson = await bb.json();
ok(bb.status === 200 && bbJson.elements && bbJson.elements.length > 0, 'GET bbmodel', `${bbJson.elements.length} elements`);
const src = await fetch(`${BASE}/api/projects/${pid}/cosmetics/${cid}/source.zip`);
ok(src.status === 200 && (await src.arrayBuffer()).byteLength > 1000, 'GET source.zip');

// ---------- 8. emote animation pose ----------
const detailEmote = await j('GET', `/api/projects/${pid}/cosmetics/${eid}`);
ok(detailEmote.status === 200 && detailEmote.data.animations.length === 1, 'Emote has animation');
const pose = await j('GET', `/api/projects/${pid}/cosmetics/${eid}/animations/animation.wave/pose?fps=20`);
ok(pose.status === 200 && pose.data.frames.length === 21 && pose.data.rig.length > 5, 'GET animation pose frames', `${pose.data.frames.length} frames, rig=${pose.data.rig.length} bones`);

// ---------- 9. export for all five plugins ----------
const mcVersions = ['1.21.4', '1.21.11'];
const targets: Array<{ plugin: string; mc: string }> = [];
for (const p of plugins.data) {
  const v = p.versions?.[0] ?? '';
  const mc = mcVersions.includes(String(v)) ? v : '1.21.11';
  targets.push({ plugin: p.id, mc });
}
for (const t of targets) {
  const exp = await j('POST', `/api/projects/${pid}/exports`, { plugin: t.plugin, mcVersion: t.mc, namespace: 'persona', cosmeticIds: [cid, eid, wid, pants.id, shirt.id] });
  ok(exp.status === 200 && exp.data.status === 'queued', `POST export ${t.plugin} (mc ${t.mc})`, `job=${exp.data.id}`);
  if (exp.status !== 200) continue;
  const expId = exp.data.id;
  let rec: any = null;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    rec = (await j('GET', `/api/projects/${pid}/exports/${expId}`)).data;
    if (rec.status === 'done' || rec.status === 'failed') break;
  }
  ok(rec?.status === 'done', `export ${t.plugin} finished`, rec?.status === 'done' ? JSON.stringify(rec.summary?.counts) : `status=${rec?.status} error=${rec?.error}`);
  if (rec?.status !== 'done') continue;
  const dl = await fetch(`${BASE}/api/projects/${pid}/exports/${expId}/download`);
  const buf = Buffer.from(await dl.arrayBuffer());
  const zipPath = `${OUT}/${t.plugin}.zip`;
  writeFileSync(zipPath, buf);
  ok(dl.status === 200 && buf.length > 5000 && buf.subarray(0, 2).toString() === 'PK', `download ${t.plugin} zip`, `${buf.length} bytes -> ${zipPath}`);
}

// ---------- 10. inspect the downloaded packages ----------
for (const t of targets) {
  const zipPath = `${OUT}/${t.plugin}.zip`;
  if (!existsSync(zipPath)) continue;
  try {
    execSync(`rm -rf "${OUT}/${t.plugin}" && unzip -o -q "${zipPath}" -d "${OUT}/${t.plugin}"`, { stdio: 'pipe' });
    const nFiles = parseInt(execSync(`rg --files "${OUT}/${t.plugin}" | wc -l`).toString().trim(), 10);
    ok(nFiles > 5, `unzip ${t.plugin} package`, `${nFiles} files`);
    const mcmeta = execSync(`rg --files "${OUT}/${t.plugin}" 2>/dev/null | rg "mcmeta" | head -2`).toString().trim();
    ok(!!mcmeta, `${t.plugin} package ships the animated .png.mcmeta`, mcmeta.split('\n')[0] ?? '');
    // limb pieces: the plugin must ship the armour layers and wire the equippable component
    const all = execSync(`rg --files "${OUT}/${t.plugin}"`).toString();
    const isHmcc = t.plugin === 'hmccosmetics';
    if (!isHmcc) {
      ok(/pants|shirt/.test(all) && (all.includes('armor/') || all.includes('equipment/') || all.includes('armor_layer')), `${t.plugin} ships armour layers for the limb pieces`);
      // Search every item-config yml (skip emotes/pack files): the armour wiring lives in the cosmetics/items config.
      const cfgs = all.split('\n').filter((f) => f.endsWith('.yml') && /Nexo\/items|Oraxen\/items|configs\/|CraftEngine\/resources/.test(f));
      let wired = false, wiredCfg = '';
      for (const cfg of cfgs) {
        const txt = execSync(`cat "${cfg}"`).toString();
        if (/IRON_(CHESTPLATE|LEGGINGS|BOOTS)|equippable|CustomArmor|equipments:/.test(txt)) { wired = true; wiredCfg = cfg; break; }
      }
      ok(wired, `${t.plugin} config wires the armour slots`, wiredCfg || cfgs.join(', '));
    } else {
      ok(!(all.includes('armor/') || all.includes('equipment/')), 'hmccosmetics correctly skips limb pieces (no component support)');
    }
  } catch (e) {
    ok(false, `unzip ${t.plugin} package`, (e as Error).message);
  }
}

// spot-check one ItemsAdder yaml and one model json exist
const ia = `${OUT}/itemsadder`;
if (existsSync(ia)) {
  const files = execSync(`rg --files ${ia}`).toString().split('\n');
  ok(files.some((f) => f.endsWith('.yml')), 'ItemsAdder package has .yml config');
  ok(files.some((f) => f.endsWith('.json') && f.includes('models')), 'ItemsAdder package has model json');
}
const hmc = `${OUT}/hmccosmetics`;
if (existsSync(hmc)) {
  const files = execSync(`rg --files ${hmc}`).toString().split('\n');
  ok(files.some((f) => f.endsWith('.yml')), 'HMCCosmetics package has .yml config');
}

// ---------- 11. error handling ----------
const badExp = await j('POST', `/api/projects/${pid}/exports`, { plugin: 'nope', mcVersion: '1.21.11' });
ok(badExp.status === 400, 'unknown plugin rejected with 400');
const badMc = await j('GET', `/api/projects/${pid}/cosmetics/${cid}/java?mc=not-a-version`);
ok(badMc.status === 400, 'bad mc version rejected with 400');
const nf = await j('GET', `/api/projects/${pid}/cosmetics/does-not-exist`);
ok(nf.status === 404, 'missing cosmetic returns 404');

// ---------- 12. CLI convert path ----------
try {
  execSync(`node --import tsx packages/engine/src/cli.ts export-all /home/z/my-project/scripts/e2e-out/bundle.zip --mc 1.21.11 --out /home/z/my-project/scripts/e2e-out/cli --unzip`, { cwd: '/home/z/my-project/persona-studio', stdio: 'pipe', input: '' });
  const cliFiles = execSync(`rg --files /home/z/my-project/scripts/e2e-out/cli | wc -l`).toString().trim();
  ok(true, 'CLI export-all ran', `${cliFiles} files written`);
} catch (e: any) {
  ok(false, 'CLI export-all ran', e.message?.slice(0, 200));
}

// ---------- 13. Java pack source (ItemsAdder-style) ----------
{
  // Prefer the user's real made-from-scratch pack when it is present in upload/.
  const realPack = '/home/z/my-project/upload/polygony_nexusset (2).zip';
  const jpz = existsSync(realPack) ? new Uint8Array(readFileSync(realPack)) : await syntheticJavaPack();
  writeFileSync(`${OUT}/javapack.zip`, jpz);
  const jform = new FormData();
  jform.append('file', new Blob([jpz]), 'javapack.zip');
  const jup = await fetch(`${BASE}/api/projects/${pid}/uploads`, { method: 'POST', body: jform });
  const jupData = await jup.json();
  const jAdded = jupData.added?.length ?? 0;
  ok(jup.status === 200 && jAdded > 0, 'Java pack upload accepted', `${jAdded} cosmetics, errors=${JSON.stringify(jupData.errors ?? [])}`);
  if (jAdded > 0) {
    const jproj = await j('GET', `/api/projects/${pid}`);
    const jwings = jproj.data.cosmetics.filter((c: any) => c.category === 'back');
    ok(jwings.length > 0, 'Java pack wings classified as back', jwings.map((c: any) => c.id).join(', '));
    const jw = jwings[0];
    const jdetail = await j('GET', `/api/projects/${pid}/cosmetics/${jw.id}`);
    const jtex = jdetail.data.textures.find((t: any) => t.frameCount > 1);
    ok(!!jtex, 'Java pack wings carry an animated texture', jtex ? `${jtex.id}: ${jtex.frameCount} frames ${jtex.frameWidth}x${jtex.frameHeight}` : 'none');
    const jjava = await j('GET', `/api/projects/${pid}/cosmetics/${jw.id}/java?mc=1.21.4`);
    ok(jjava.status === 200 && jjava.data.wearMode === 'head_slot', 'Java pack wings convert to a wearable', `wearMode=${jjava.data.wearMode}`);
    const jexp = await j('POST', `/api/projects/${pid}/exports`, { plugin: 'itemsadder', mcVersion: '1.21.4', namespace: 'persona', cosmeticIds: [jw.id] });
    let jrec: any = null;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 500));
      jrec = (await j('GET', `/api/projects/${pid}/exports/${jexp.data.id}`)).data;
      if (jrec.status === 'done' || jrec.status === 'failed') break;
    }
    ok(jrec?.status === 'done', 'Java pack export finished', JSON.stringify(jrec?.summary?.counts ?? jrec));
    if (jrec?.status === 'done') {
      const buf = Buffer.from(await (await fetch(`${BASE}/api/projects/${pid}/exports/${jexp.data.id}/download`)).arrayBuffer());
      writeFileSync(`${OUT}/javapack-export.zip`, buf);
      execSync(`unzip -o -q "${OUT}/javapack-export.zip" -d "${OUT}/javapack-export"`, { stdio: 'pipe' });
      const jmc = execSync(`rg --files "${OUT}/javapack-export" | rg "${jw.id}.*mcmeta" | head -1`).toString().trim();
      ok(!!jmc, 'Java pack export ships the animated mcmeta', jmc);
      if (jmc) {
        const mc = JSON.parse(readFileSync(jmc).toString());
        ok(typeof mc.animation?.frametime === 'number' && mc.animation.frametime >= 1, 'Java pack mcmeta has the source frame time', `frametime=${mc.animation?.frametime}`);
      }
    }
  }
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECKS FAILED`);
process.exit(failures === 0 ? 0 : 1);

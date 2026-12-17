/** Batch check: upload the full cosmetics bundles, convert everything, verify animations + slots + emotes. */
const BASE = 'http://127.0.0.1:3000';
import { readFileSync } from 'node:fs';

async function api(method: string, path: string, body?: unknown, raw?: boolean): Promise<any> {
  const headers: Record<string, string> = {};
  let payload: unknown;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const ct = res.headers.get('content-type') ?? '';
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${ct.includes('json') ? JSON.stringify(await res.json()).slice(0, 300) : (await res.text()).slice(0, 200)}`);
  return raw ? Buffer.from(await res.arrayBuffer()) : ct.includes('json') ? res.json() : res.text();
}

const form = (file: string, buf: Buffer, type = 'application/zip') => {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(buf)], { type }), file);
  return f;
};

async function main() {
  const proj = await api('POST', '/api/projects', { name: 'Full Batch ' + Date.now() });
  const pid = proj.id;
  console.log('PROJECT_ID=' + pid);
  for (const f of ['cosmetics.zip', 'cosmetics1.zip']) {
    const buf = readFileSync('/home/z/my-project/upload/' + f);
    const r = await api('POST', `/api/projects/${pid}/uploads`, form(f, buf));
    console.log('upload', f, '->', (r.added ?? []).length, 'added,', (r.errors ?? []).length, 'errors');
    for (const e of r.errors ?? []) console.log('  ERR', JSON.stringify(e).slice(0, 160));
  }
  const list = (await api('GET', `/api/projects/${pid}`)).cosmetics;
  console.log('total cosmetics:', list.length);

  let animated = 0, mcmetaOk = 0, emotes = 0, emoteFrames = 0, limb = 0, head = 0, back = 0, displayOnly = 0, errors = 0;
  const wearModes: Record<string, number> = {};
  const bad: string[] = [];
  for (const c of list) {
    try {
      const j = await api('GET', `/api/projects/${pid}/cosmetics/${c.id}/java?mc=1.21.4`);
      wearModes[j.wearMode] = (wearModes[j.wearMode] ?? 0) + 1;
      const hasAnim = (j.textures ?? []).some((t: any) => t.mcmeta);
      if (hasAnim) { animated++; mcmetaOk++; }
      if (j.wearMode === 'emote') { emotes++; emoteFrames += j.emote?.frameCount ?? 0; if (!j.emote?.frameCount) bad.push(`${c.id}: emote 0 frames`); }
      if (j.wearMode === 'limb_slot') {
        limb++;
        if (!j.equipment) bad.push(`${c.id}: limb_slot without equipment`);
        if (j.category === 'full_body' && !j.equipment) bad.push(`${c.id}: full body without equipment`);
      }
      if (j.wearMode === 'head_slot') head++;
      if (j.wearMode === 'not_wearable') { displayOnly++; if (!j.emote) bad.push(`${c.id}: not wearable (${j.category})`); }
      const hardErr = (j.diagnostics ?? []).find((d: any) => d.level === 'error');
      if (hardErr) { errors++; bad.push(`${c.id}: [error] ${hardErr.message.slice(0, 90)}`); }
    } catch (e) {
      errors++; bad.push(`${c.id}: ${String(e.message).slice(0, 110)}`);
    }
  }
  console.log('wearModes:', JSON.stringify(wearModes));
  console.log('animated textures with mcmeta:', mcmetaOk, '/', list.length);
  console.log('emotes:', emotes, 'total frames:', emoteFrames);
  console.log('limb wearables:', limb, '| head wearables:', head, '| display only:', displayOnly, '| hard errors:', errors);
  for (const b of bad.slice(0, 30)) console.log('  !', b);
}
main().catch((e) => { console.error('FATAL', e.message); process.exit(1); });

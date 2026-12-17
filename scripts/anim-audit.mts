/**
 * Animation & position audit: uploads reference persona pieces to a fresh project,
 * converts them, and prints what actually ships.
 */
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
import { readFileSync } from 'node:fs';

async function api(method: string, path: string, body?: unknown, raw?: boolean): Promise<any> {
  const headers: Record<string, string> = {};
  let payload: unknown;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const ct = res.headers.get('content-type') ?? '';
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${ct.includes('json') ? JSON.stringify(await res.json()).slice(0, 500) : (await res.text()).slice(0, 200)}`);
  return raw ? Buffer.from(await res.arrayBuffer()) : ct.includes('json') ? res.json() : res.text();
}

const form = (file: string, buf: Buffer, type = 'application/zip') => {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(buf)], { type }), file);
  return f;
};

async function main() {
  const proj = await api('POST', '/api/projects', { name: 'Anim Audit ' + Date.now() });
  const pid = proj.id;
  console.log('PROJECT_ID=' + pid);

  const files = [
    '/home/z/my-project/upload/Six Seven Wings (persona).zip',
    '/tmp/ref/cosmetics/Cosmic Pants (persona).zip',
    '/tmp/ref/cosmetics/Dark Boots (persona).zip',
    '/tmp/ref/cosmetics/Flaming Skull Shirt (persona).zip',
    '/tmp/ref/cosmetics1/Red Fox Tail (persona).zip',
    '/tmp/ref/cosmetics1/Mermaid Tail (persona).zip',
    '/tmp/ref/cosmetics/Propeller Toy Hat (persona).zip',
    '/tmp/ref/cosmetics1/Floss Emote (persona).zip',
    '/tmp/ref/cosmetics/Ninja Poses Animation (persona).zip',
    '/tmp/ref/cosmetics/Pink Dress (persona).zip',
    '/tmp/ref/cosmetics1/Plague Doctor Coat (persona).zip',
    '/tmp/ref/cosmetics/Villager Mask (persona).zip',
  ];
  for (const f of files) {
    const buf = readFileSync(f);
    const r = await api('POST', `/api/projects/${pid}/uploads`, form(f.split('/').pop()!, buf));
    for (const a of r.added ?? []) console.log('upload', f.split('/').pop(), '->', `${a.id} [${a.pieceType} -> ${a.category}]`);
    for (const e of r.errors ?? []) console.log('UPLOAD ERROR', JSON.stringify(e));
  }

  const list = await api('GET', `/api/projects/${pid}`);
  for (const c of list.cosmetics ?? []) {
    const j = await api('GET', `/api/projects/${pid}/cosmetics/${c.id}/java?mc=1.21.4`);
    console.log(`\n=== ${c.id} [${j.category}] wearMode=${j.wearMode}`);
    if (j.wearable) console.log('  wearable elements:', j.wearable.stats?.elements, '| display.head:', JSON.stringify(j.wearable.model?.display?.head));
    if (j.display) console.log('  display-only elements:', j.display.stats?.elements);
    if (j.unwornParts?.length) console.log('  unwornParts:', j.unwornParts.join(', '));
    for (const t of j.textures ?? []) console.log('  texture:', t.path, '| mcmeta:', JSON.stringify(t.mcmeta));
    if (j.emote) console.log('  emote frames:', j.emote.frameCount, '| warnings:', j.emote.warnings);
    for (const d of j.diagnostics ?? []) console.log(`  [${d.level}] ${d.code}: ${d.message}`);
  }
}

main().catch((e) => { console.error('FATAL', e.message); process.exit(1); });

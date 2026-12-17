/** Export the audit project to all plugins and dump the six_seven_wings + cosmic_pants + dark_boots files. */
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
import { writeFileSync, mkdirSync } from 'node:fs';

const pid = process.argv[2];
if (!pid) throw new Error('usage: node anim-export.mts <projectId>');

async function api(method: string, path: string, body?: unknown, raw?: boolean): Promise<any> {
  const headers: Record<string, string> = {};
  let payload: unknown;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const ct = res.headers.get('content-type') ?? '';
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${ct.includes('json') ? JSON.stringify(await res.json()).slice(0, 400) : (await res.text()).slice(0, 300)}`);
  return raw ? Buffer.from(await res.arrayBuffer()) : ct.includes('json') ? res.json() : res.text();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  mkdirSync('/tmp/excheck2', { recursive: true });
  for (const plugin of ['itemsadder', 'oraxen', 'nexo', 'hmccosmetics', 'craftengine']) {
    const ex = await api('POST', `/api/projects/${pid}/exports`, { plugin, mcVersion: '1.21.4', namespace: 'persona' });
    let st = ex;
    for (let i = 0; i < 120 && (st.status === 'queued' || st.status === 'running'); i++) { await sleep(500); st = await api('GET', `/api/projects/${pid}/exports/${ex.id}`); }
    const zip = await api('GET', `/api/projects/${pid}/exports/${ex.id}/download`, undefined, true);
    writeFileSync(`/tmp/excheck2/${plugin}.zip`, zip);
    const meta = await api('GET', `/api/projects/${pid}/exports/${ex.id}`);
    console.log(plugin, st.status, JSON.stringify(st.summary ?? meta.summary ?? st.error), zip.length, 'bytes');
  }
  console.log('done -> /tmp/excheck2/');
}
main().catch((e) => { console.error('FATAL', e.message); process.exit(1); });

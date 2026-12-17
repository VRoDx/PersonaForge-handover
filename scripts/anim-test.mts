/* Test animation handling with the two user-uploaded reference files. */
const BASE = 'http://127.0.0.1:3000';
import * as fs from 'node:fs';
import * as path from 'node:path';

async function j(method: string, url: string, body?: unknown, raw?: boolean) {
  const res = await fetch(BASE + url, {
    method,
    body: body instanceof FormData || typeof body === 'string' || body === undefined ? body : JSON.stringify(body),
    headers: body instanceof FormData ? undefined : body === undefined ? {} : { 'content-type': 'application/json' },
  });
  const data = raw ? Buffer.from(await res.arrayBuffer()) : await res.json().catch(() => null);
  return { status: res.status, data } as { status: number; data: any };
}

async function main() {
  // 1. Upload the persona wing
  const project = (await j('POST', '/api/projects', { name: 'anim-test' })).data;
  const pid = project.id;
  console.log('project:', pid);

  for (const [label, file] of [
    ['persona', '/home/z/my-project/upload/Six Seven Wings (persona).zip'],
    ['nexusset', '/home/z/my-project/upload/polygony_nexusset (2).zip'],
  ] as const) {
    const fd = new FormData();
    fd.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
    const up = await j('POST', `/api/projects/${pid}/uploads`, fd);
    console.log(`\n=== ${label} upload status ${up.status} ===`);
    const cos = (up.data?.added ?? [])[0];
    if (!cos) { console.log('ERRORS:', JSON.stringify(up.data?.errors ?? up.data)); continue; }
    const full = (await j('GET', `/api/projects/${pid}/cosmetics/${cos.id}`)).data;
    console.log('id:', full.id, '| content:', full.content, '| category:', full.classification?.category, '| wearable:', full.classification?.wearable);
    console.log('textures:', (full.textures ?? []).map((t: any) => `${t.id} ${t.width}x${t.height} frame:${t.frameWidth}x${t.frameHeight} count:${t.frameCount} layout:${t.layout?.kind} role:${t.role}`));
    console.log('models:', (full.models ?? []).map((m: any) => `${m.identifier} tex:${m.textureId} tw:${m.textureWidth} th:${m.textureHeight} bones:${m.bones?.length}`));
    // diagnostics summary
    const diags: any[] = full.diagnostics ?? [];
    for (const d of diags) if (d.level === 'error' || d.level === 'warning') console.log(`  [${d.level}] ${d.code}: ${d.message.slice(0, 140)}`);
    if (!full.models?.length) continue;
    // export for all 5 plugins and check files
    for (const plugin of ['itemsadder', 'oraxen', 'hmccosmetics', 'nexo', 'craftengine']) {
      const ex = await j("POST", `/api/projects/${pid}/exports`, { plugin, mcVersion: "1.21.4", namespace: "persona", includeAll: false, cosmetics: [full.id] });
      if (ex.status !== 200) { console.log(`  export ${plugin}: ${ex.status} ${JSON.stringify(ex.data)}`); continue; }
      const eid = ex.data.id;
      let done = false;
      for (let i = 0; i < 40 && !done; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const st = await j('GET', `/api/projects/${pid}/exports/${eid}`);
        done = st.data?.status === 'done' || st.data?.status === 'failed';
        if (done && st.data?.status === 'done') {
          const zip = await j('GET', `/api/projects/${pid}/exports/${eid}/download`, undefined, true);
          console.log(`  export ${plugin}: ${st.data.status} zip ${zip.data.length} bytes`);
          const { execSync } = await import('node:child_process');
          const dir = `/tmp/animtest/${cos.id}/${plugin}`;
          execSync(`rm -rf ${dir} && mkdir -p ${dir}`);
          fs.writeFileSync(`${dir}/out.zip`, zip.data);
          execSync(`cd ${dir} && unzip -q out.zip`);
          // find model json + textures for this cosmetic
          const out = execSync(`cd ${dir} && grep -rl "${cos.id}" --include="*.json" assets/ 2>/dev/null | head -5 || true`).toString().trim();
          const texDir = execSync(`cd ${dir} && find assets -path "*${cos.id}*" -name "*.png" 2>/dev/null | head -5 || true`).toString().trim();
          const mcmetas = execSync(`cd ${dir} && find assets -path "*${cos.id}*" -name "*.mcmeta" 2>/dev/null | head -5 || true`).toString().trim();
          console.log('    model files:', out.split('\n').filter(Boolean).join(' , '));
          console.log('    textures:', texDir.split('\n').filter(Boolean).join(' , '));
          console.log('    mcmeta:', mcmetas.split('\n').filter(Boolean).join(' , ') || 'NONE');
        }
        if (done && st.data?.status === 'failed') console.log(`  export ${plugin}: FAILED`, JSON.stringify(st.data));
      }
    }
    // Dump one Java model JSON to check UV scale for animated textures
    break;
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

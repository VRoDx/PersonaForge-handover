#!/usr/bin/env node
/**
 * Persona Studio CLI.
 *   inspect <bundle.zip> [--json]
 *   export  <bundle.zip> --plugin <id> [--plugin-version v] [--mc 1.21.4] [--namespace persona] [--out dir] [--frame-time 2]
 *           [--model-icon] [--allow-unverified] [--unzip]
 *           (--model-icon: use the 3D model itself as the inventory icon instead of a rendered picture)
 *   export-all <bundle.zip> [--mc 1.21.4] [--out dir]     one package per plugin
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { PLUGINS, buildPackage, inspectUpload, type PluginId } from './index.js';

const args = process.argv.slice(2);
const cmd = args[0];
const input = args[1];
const flag = (name: string, d?: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : d; };
const has = (name: string) => args.includes(`--${name}`);

async function load() {
  if (!input) usage();
  const r = await inspectUpload(new Uint8Array(await readFile(input)), input);
  for (const e of r.errors) console.error(`! ${e.file}: ${e.error}`);
  return r;
}

function usage(): never {
  console.error('usage: persona-studio <inspect|export|export-all> <bundle.zip> [options]\n  plugins: ' + Object.keys(PLUGINS).join(', '));
  process.exit(2);
}

async function runExport(plugin: PluginId, cosmetics: Awaited<ReturnType<typeof load>>['cosmetics'], outDir: string) {
  const p = PLUGINS[plugin];
  const pkg = await buildPackage(cosmetics, {
    plugin, pluginVersion: flag('plugin-version', p.versions[0])!, mcVersion: flag('mc', '1.21.4')!, namespace: flag('namespace', 'persona')!,
    flatIcon: !has('model-icon'), frameTime: Number(flag('frame-time', '2')), allowUnverifiedVersion: has('allow-unverified'),
  });
  await mkdir(outDir, { recursive: true });
  const zipPath = join(outDir, `${plugin}.zip`);
  await writeFile(zipPath, pkg.zip);
  if (has('unzip')) {
    for (const [path, v] of pkg.files) {
      const f = join(outDir, plugin, path);
      await mkdir(dirname(f), { recursive: true });
      await writeFile(f, v);
    }
  }
  const counts: Record<string, number> = {};
  for (const r of pkg.export.reports) counts[r.status] = (counts[r.status] ?? 0) + 1;
  console.log(`${p.name}: ${zipPath} (${pkg.files.size} files) ${JSON.stringify(counts)}\n  ${pkg.validation.summary}`);
  for (const i of pkg.validation.issues.filter((x) => x.level === 'error').slice(0, 20)) console.log(`  ERROR ${i.cosmetic ?? i.file ?? ''}: ${i.message}`);
  return pkg.validation.ok;
}

if (cmd === 'inspect') {
  const r = await load();
  if (has('json')) console.log(JSON.stringify(r.cosmetics.map(({ textures, ...c }) => ({ ...c, textures: textures.map(({ png, ...t }) => { void png; return t; }) })), null, 2));
  else {
    for (const c of r.cosmetics) {
      const e = c.diagnostics.filter((d) => d.level === 'error').length, w = c.diagnostics.filter((d) => d.level === 'warning').length;
      console.log(`${c.id.padEnd(44)} ${c.classification.category.padEnd(10)} ${c.content.padEnd(15)} models=${c.models.length} textures=${c.textures.length} animations=${c.animations.length} errors=${e} warnings=${w}`);
    }
    console.log(`${r.cosmetics.length} cosmetic(s), ${r.errors.length} unreadable file(s)`);
  }
} else if (cmd === 'export') {
  const plugin = flag('plugin') as PluginId | undefined;
  if (!plugin || !PLUGINS[plugin]) usage();
  const r = await load();
  const ok = await runExport(plugin, r.cosmetics, resolve(flag('out', 'out')!));
  process.exit(ok ? 0 : 1);
} else if (cmd === 'export-all') {
  const r = await load();
  let ok = true;
  for (const plugin of Object.keys(PLUGINS) as PluginId[]) ok = (await runExport(plugin, r.cosmetics, resolve(flag('out', 'out')!))) && ok;
  process.exit(ok ? 0 : 1);
} else usage();

// Drives the built web UI against a running server. Usage: BASE=http://127.0.0.1:8790 node scripts/web-e2e.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, statSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8790';
const BUNDLE = process.env.BUNDLE;
if (!BUNDLE) { console.error('Set BUNDLE to a persona bundle ZIP'); process.exit(2); }
const SHOTS = new URL('../docs/screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const dl = '/tmp/ps-e2e-downloads';
mkdirSync(dl, { recursive: true });

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
page.on('requestfailed', (r) => problems.push(`[requestfailed] ${r.url()}`));
page.on('response', (r) => { if (r.status() >= 400) problems.push(`[http ${r.status()}] ${r.url()}`); });

const shot = (name) => page.screenshot({ path: `${SHOTS}${name}.png` });
const step = async (name, fn) => { try { await fn(); console.log('OK  ', name); } catch (e) { console.log('FAIL', name, '-', e.message.split('\n')[0]); await shot(`fail-${name}`).catch(() => {}); } };
const settle = (ms = 600) => page.waitForTimeout(ms);

let pid;
await step('dashboard-create-project', async () => {
  await page.goto(BASE + '/');
  await page.getByTestId('plugin-matrix').waitFor();
  await shot('01-dashboard-empty');
  await page.getByTestId('project-name').fill('Demo bundle');
  await page.getByTestId('create-project').click();
  await page.waitForURL(/\/projects\/[^/]+\/upload/);
  pid = page.url().match(/projects\/([^/]+)/)[1];
});

await step('upload-bundle', async () => {
  await page.getByTestId('file-input').setInputFiles(BUNDLE);
  await page.getByTestId('added-list').waitFor({ timeout: 120000 });
  await settle();
  const rows = await page.getByTestId('added-list').locator('tbody tr').count();
  console.log('     added rows:', rows);
  if (rows !== 53) throw new Error(`expected 53 added, got ${rows}`);
  await shot('02-upload');
});

await step('dashboard-with-project', async () => {
  await page.goto(BASE + '/');
  await page.getByTestId('project-row').first().waitFor();
  await settle(800);
  await shot('03-dashboard');
});

await step('library-filter', async () => {
  await page.goto(`${BASE}/projects/${pid}/library`);
  await page.getByTestId('cosmetic-card').first().waitFor();
  await settle(2500);
  await shot('04-library');
  await page.getByTestId('library-search').fill('hat');
  const n1 = await page.getByTestId('cosmetic-card').count();
  await page.getByTestId('library-search').fill('');
  await page.getByTestId('library-category').selectOption('back');
  const n2 = await page.getByTestId('cosmetic-card').count();
  await page.getByTestId('library-category').selectOption('all');
  await page.getByTestId('library-content').selectOption('texture_only');
  const n3 = await page.getByTestId('cosmetic-card').count();
  console.log(`     search "hat": ${n1}, category back: ${n2}, texture_only: ${n3}`);
  await page.getByTestId('library-content').selectOption('all');
});

await step('inspector-cauldron-hat', async () => {
  await page.goto(`${BASE}/projects/${pid}/inspector/cauldron_hat`);
  await page.getByTestId('geometry-stats').waitFor();
  await settle(800);
  await shot('05-inspector');
  await page.goto(`${BASE}/projects/${pid}/inspector/flaming_skull_shirt`);
  await page.getByTestId('missing-info').waitFor();
  await settle(500);
  await shot('05b-inspector-texture-only');
});

await step('editor-cauldron-hat', async () => {
  await page.goto(`${BASE}/projects/${pid}/editor/cauldron_hat`);
  await page.getByTestId('viewport-canvas').waitFor();
  await page.getByTestId('java-summary').waitFor();
  await settle(2500);
  await shot('06-editor');
  const stats = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=viewport-canvas]');
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    const bg = [0x0d, 0x0e, 0x1d]; let non = 0; const colors = new Set();
    for (let i = 0; i < d.length; i += 4) { if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 30) { non++; if (colors.size < 400) colors.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); } }
    return { w: c.width, h: c.height, nonBackground: non, distinctColors: colors.size };
  });
  console.log('     canvas', JSON.stringify(stats));
  if (stats.nonBackground < 2000) throw new Error('canvas looks empty');
});

await step('editor-interactions', async () => {
  await page.getByTestId('toggle-wireframe').click(); await settle(400); await shot('06b-editor-wireframe');
  await page.getByTestId('toggle-wireframe').click();
  await page.getByTestId('toggle-textures').click(); await settle(400); await shot('06c-editor-untextured');
  await page.getByTestId('toggle-textures').click();
  await page.getByRole('button', { name: 'Front' }).click(); await settle(400);
  await page.getByTestId('cube-node').first().click(); await settle(500);
  await page.getByTestId('uv-canvas').scrollIntoViewIfNeeded();
  await shot('06d-editor-selected-cube-uv');
  await page.getByTestId('mc-select').selectOption('1.21.11'); await settle(800);
  console.log('     java wear mode @1.21.11:', await page.getByTestId('wear-mode').innerText());
  // attachment edit + save + reset
  await page.getByTestId('off-y').fill('3'); await page.getByTestId('rot-y').fill('20'); await page.getByTestId('scale').fill('1.2'); await settle(400);
  await page.getByTestId('save-attachment').click(); await page.getByText('Saved override').waitFor();
  const saved = await page.evaluate(async (p) => (await (await fetch(`/api/projects/${p}`)).json()).overrides.cauldron_hat, pid);
  console.log('     saved override', JSON.stringify(saved));
  await shot('06e-editor-attachment-saved');
  await page.getByTestId('reset-attachment').click(); await page.getByText('Reset to automatic attachment').waitFor();
  const after = await page.evaluate(async (p) => (await (await fetch(`/api/projects/${p}`)).json()).overrides.cauldron_hat ?? null, pid);
  console.log('     after reset override', JSON.stringify(after));
  // alex + variant
  await page.getByRole('button', { name: 'Alex' }).click(); await settle(400);
});

await step('editor-back-item', async () => {
  await page.goto(`${BASE}/projects/${pid}/editor/black_infernal_flame_reaper_skeleton_wings`);
  await page.getByTestId('anchor-y').waitFor();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await settle(2500);
  await shot('06f-editor-back-item');
});

await step('animation-avatar-state', async () => {
  await page.goto(`${BASE}/projects/${pid}/animation/avatar_state`);
  await page.getByTestId('scrubber').waitFor();
  await page.getByTestId('tl-row').first().waitFor();
  await settle(1500);
  await shot('07-animation-t0');
  const t = async () => (await page.getByTestId('time-label').innerText());
  await page.getByTestId('scrubber').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '1.5'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(600); console.log('     ', await t()); await shot('07b-animation-t1.5');
  await page.getByTestId('scrubber').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '3.5'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(600); console.log('     ', await t()); await shot('07c-animation-t3.5');
  await page.getByTestId('scrubber').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '0'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.getByTestId('play-pause').click(); await settle(1200);
  console.log('      playing →', await t());
  await page.getByTestId('play-pause').click();
});

await step('icon-studio', async () => {
  await page.goto(`${BASE}/projects/${pid}/icons/cauldron_hat`);
  await page.getByTestId('icon-img').waitFor();
  await settle(1200);
  await page.getByTestId('icon-yaw').fill('-40');
  await page.getByTestId('icon-player').check();
  await settle(2500);
  await shot('08-icon-studio');
});

await step('validation', async () => {
  await page.goto(`${BASE}/projects/${pid}/validation`);
  await page.getByTestId('val-row').first().waitFor();
  await settle(6000);
  await page.getByTestId('val-row').nth(1).click();
  await settle(600);
  await shot('09-validation');
});

await step('export-itemsadder', async () => {
  await page.goto(`${BASE}/projects/${pid}/export`);
  await page.getByTestId('start-export').waitFor();
  await settle(1200);
  await shot('10-export-form');
  await page.getByTestId('start-export').click();
  await page.getByTestId('export-summary').waitFor({ timeout: 240000 });
  await page.getByTestId('instructions').waitFor();
  await settle(800);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-download').click()]);
  const out = `${dl}/${download.suggestedFilename()}`;
  await download.saveAs(out);
  console.log('     downloaded', out, statSync(out).size, 'bytes');
  await shot('10b-export-done');
  await page.evaluate(() => document.querySelector('[data-testid=instructions]').scrollIntoView());
  await shot('10c-export-instructions');
});

await step('export-unverified-422', async () => {
  await page.goto(`${BASE}/projects/${pid}/export`);
  await page.getByTestId('plugin-select').waitFor();
  await page.getByTestId('plugin-version').fill('9.9.9');
  await page.getByTestId('start-export').click();
  await page.getByRole('alert').waitFor();
  console.log('     error:', (await page.getByRole('alert').innerText()).slice(0, 160));
  await shot('10d-export-422');
});

console.log('--- console/network problems:', problems.length);
for (const p of [...new Set(problems)].slice(0, 25)) console.log(p);
await browser.close();

// Mobile pass (390x844 touch) + quick overflow sweeps at 360x740 and 820x1180.
// Usage: BASE=http://127.0.0.1:8795 BUNDLE=cosmetics.zip [PID=<project id>] CHROME_PATH=... node scripts/web-e2e-mobile.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, statSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8790';
const BUNDLE = process.env.BUNDLE;
let pid = process.env.PID;
if (!pid && !BUNDLE) { console.error('Set PID (project with cosmetics) or BUNDLE (zip to upload)'); process.exit(2); }
const SHOTS = new URL('../docs/screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const dl = '/tmp/ps-e2e-mobile-downloads';
mkdirSync(dl, { recursive: true });
const BG = [0x0d, 0x0e, 0x1d];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true };
const ctx = await browser.newContext(phone);
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`[console] ${m.text()}`); });

let pass = 0; let fail = 0;
const step = async (name, fn) => {
  try { await fn(); pass++; console.log('OK  ', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message.split('\n')[0]); await page.screenshot({ path: `${SHOTS}fail-m-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); }
};
const settle = (ms = 700) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `${SHOTS}${name}.png` });

async function overflow(p, label) {
  const o = await p.evaluate(() => {
    const c = document.querySelector('.content');
    return { doc: document.documentElement.scrollWidth, win: window.innerWidth, content: c ? c.scrollWidth : 0, contentW: c ? c.clientWidth : 0 };
  });
  if (o.doc > o.win + 1) throw new Error(`${label}: page overflows horizontally (${o.doc} > ${o.win})`);
  if (o.content > o.contentW + 1) throw new Error(`${label}: content overflows (${o.content} > ${o.contentW})`);
}

async function canvasStats(p) {
  return p.evaluate((bg) => {
    const c = document.querySelector('[data-testid=viewport-canvas]');
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    const d = x.getImageData(0, 0, t.width, t.height).data;
    let non = 0; let sum = 0;
    for (let i = 0; i < d.length; i += 4) { if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 30) non++; sum = (sum + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + i) % 1000003; }
    return { w: c.width, h: c.height, non, hash: sum };
  }, BG);
}

async function swipe(p, from, to, steps = 12) {
  const cdp = await p.context().newCDPSession(p);
  const pt = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.x, from.y) });
  for (let i = 1; i <= steps; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

const route = (path) => `${BASE}/projects/${pid}/${path}`;

if (!pid) {
  await step('create project + upload bundle on phone', async () => {
    await page.goto(BASE + '/');
    await page.getByTestId('project-name').fill('Mobile bundle');
    await page.getByTestId('create-project').click();
    await page.waitForURL(/\/projects\/[^/]+\/upload/);
    pid = page.url().match(/projects\/([^/]+)/)[1];
    await page.getByTestId('file-input').setInputFiles(BUNDLE);
    await page.getByTestId('added-list').waitFor({ timeout: 120000 });
    const rows = await page.getByTestId('added-list').locator('tbody tr').count();
    if (rows !== 53) throw new Error(`expected 53 added, got ${rows}`);
    await settle(800);
    await overflow(page, 'upload result');
    await shot('m-02-upload-done');
  });
}
if (!pid) { console.log('no project, aborting'); await browser.close(); process.exit(1); }
console.log('project', pid);

await step('viewport meta + theme-color', async () => {
  await page.goto(BASE + '/');
  const m = await page.evaluate(() => ({ vp: document.querySelector('meta[name=viewport]')?.content, tc: document.querySelector('meta[name=theme-color]')?.content }));
  if (!/viewport-fit=cover/.test(m.vp ?? '') || !m.tc) throw new Error(JSON.stringify(m));
});

await step('dashboard', async () => {
  await page.goto(BASE + '/');
  await page.getByTestId('project-row').first().waitFor();
  await settle(1000);
  await overflow(page, 'dashboard');
  await shot('m-01-dashboard');
  await page.getByTestId('plugin-matrix').scrollIntoViewIfNeeded(); await settle(500);
  await overflow(page, 'dashboard matrix');
  await shot('m-01b-dashboard-matrix');
});

await step('upload screen', async () => {
  await page.goto(route('upload'));
  await page.getByTestId('dropzone').waitFor(); await settle(700);
  await overflow(page, 'upload'); await shot('m-02-upload');
});

await step('library + filters', async () => {
  await page.goto(route('library'));
  await page.getByTestId('cosmetic-card').first().waitFor(); await settle(2500);
  await overflow(page, 'library'); await shot('m-03-library');
  await page.getByTestId('library-search').fill('hat');
  const n = await page.getByTestId('cosmetic-card').count();
  if (!n || n >= 53) throw new Error(`search count ${n}`);
  await page.getByTestId('library-search').fill('');
  await settle(300);
  await overflow(page, 'library filtered');
});

await step('inspector', async () => {
  await page.goto(route('inspector/cauldron_hat'));
  await page.getByTestId('geometry-stats').waitFor(); await settle(900);
  await overflow(page, 'inspector'); await shot('m-04-inspector');
  await page.getByTestId('geometry-stats').scrollIntoViewIfNeeded(); await settle(400);
  await shot('m-04b-inspector-tables');
  await page.goto(route('inspector/flaming_skull_shirt'));
  await page.getByTestId('missing-info').waitFor(); await settle(500);
  await overflow(page, 'inspector texture-only');
});

await step('3D editor: canvas, touch orbit, panes', async () => {
  await page.goto(route('editor/cauldron_hat'));
  await page.getByTestId('viewport-canvas').waitFor(); await page.getByRole('button', { name: 'Bones' }).waitFor();
  await settle(2500);
  await overflow(page, 'editor');
  const a = await canvasStats(page);
  console.log('     canvas', JSON.stringify(a));
  if (a.non < 1500) throw new Error('canvas looks empty');
  const box = await page.getByTestId('viewport-canvas').boundingBox();
  const vh = await page.evaluate(() => window.innerHeight);
  if (box.height < vh * 0.3 || box.height > vh * 0.62) throw new Error(`viewport height ${box.height} of ${vh}`);
  const ta = await page.getByTestId('viewport-canvas').evaluate((el) => getComputedStyle(el).touchAction);
  if (ta !== 'none') throw new Error(`touch-action ${ta}`);
  await shot('m-05-editor');
  // touch drag orbits the camera (render changes)
  await swipe(page, { x: box.x + box.width * 0.3, y: box.y + box.height * 0.5 }, { x: box.x + box.width * 0.7, y: box.y + box.height * 0.5 });
  await settle(600);
  const b = await canvasStats(page);
  if (b.hash === a.hash) throw new Error('touch drag did not change the render');
  console.log('     orbit changed render:', a.hash !== b.hash, 'non-bg px', b.non);
  await shot('m-05b-editor-orbited');
  // tabbed panes below the viewport
  await page.getByTestId('cube-node').first().click(); await settle(400);
  if (!(await page.getByTestId('cube-info').isVisible())) throw new Error('cube info not visible');
  await shot('m-05c-editor-bones');
  await page.getByRole('button', { name: 'Attach' }).click(); await page.getByTestId('off-y').waitFor(); await settle(300);
  await overflow(page, 'editor attach');
  await page.getByTestId('off-y').fill('2'); await page.getByTestId('save-attachment').click(); await page.getByText('Saved override').waitFor();
  await page.getByTestId('toasts').getByText('Attachment override stored').waitFor();
  await shot('m-05d-editor-attach');
  await page.getByTestId('reset-attachment').click(); await page.getByText('Reset to automatic attachment').waitFor();
  await page.getByRole('button', { name: 'Java' }).click(); await page.getByTestId('java-summary').waitFor(); await settle(500);
  await overflow(page, 'editor java'); await shot('m-05e-editor-java');
  await page.getByRole('button', { name: 'UV' }).click(); await page.getByTestId('uv-canvas').waitFor(); await settle(400);
  await overflow(page, 'editor uv'); await shot('m-05f-editor-uv');
});

await step('animation: panes + scrub + play', async () => {
  await page.goto(route('animation/avatar_state'));
  await page.getByTestId('scrubber').waitFor(); await page.getByTestId('tl-row').first().waitFor(); await settle(1800);
  await overflow(page, 'animation');
  const s = await canvasStats(page);
  if (s.non < 1000) throw new Error('animation canvas empty');
  await shot('m-06-animation');
  await page.getByTestId('scrubber').evaluate((el) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '1.5'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(600);
  if (!/1\.50s/.test(await page.getByTestId('time-label').innerText())) throw new Error('scrub did not update time');
  await page.getByTestId('play-pause').click(); await settle(800); await page.getByTestId('play-pause').click();
  await page.getByRole('button', { name: 'Keyframes' }).click(); await page.getByTestId('bone-select').waitFor(); await settle(400);
  await overflow(page, 'animation keyframes'); await shot('m-06b-animation-keys');
  await page.getByRole('button', { name: 'Info' }).click(); await page.getByTestId('target-support').waitFor(); await settle(300);
  await overflow(page, 'animation info'); await shot('m-06c-animation-info');
});

await step('icon studio', async () => {
  await page.goto(route('icons/cauldron_hat'));
  await page.getByTestId('icon-img').waitFor(); await settle(1500);
  await overflow(page, 'icons'); await shot('m-07-icons');
  await page.getByTestId('icon-yaw').fill('-40');
  await page.getByTestId('icon-player').check(); await settle(2200);
  await overflow(page, 'icons player'); await shot('m-07b-icons-player');
});

await step('validation', async () => {
  await page.goto(route('validation'));
  await page.getByTestId('val-row').first().waitFor(); await settle(6000);
  await page.getByTestId('val-row').nth(1).click(); await settle(500);
  await overflow(page, 'validation'); await shot('m-08-validation');
});

await step('export: start, complete, download', async () => {
  await page.goto(route('export'));
  await page.getByTestId('start-export').waitFor(); await settle(1000);
  await overflow(page, 'export'); await shot('m-09-export');
  await page.getByTestId('start-export').click();
  await page.getByTestId('export-status').waitFor({ timeout: 30000 });
  await settle(400); await shot('m-09b-export-running');
  await page.getByTestId('export-summary').waitFor({ timeout: 240000 });
  await page.getByTestId('instructions').waitFor(); await settle(800);
  await overflow(page, 'export done');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-download').click()]);
  const out = `${dl}/${download.suggestedFilename()}`;
  await download.saveAs(out);
  const size = statSync(out).size;
  console.log('     downloaded', out, size, 'bytes');
  if (size < 1000) throw new Error('download too small');
  await page.getByTestId('export-status').scrollIntoViewIfNeeded();
  await shot('m-09c-export-done');
  await page.getByTestId('report-table').scrollIntoViewIfNeeded(); await settle(300);
  await overflow(page, 'export report'); await shot('m-09d-export-report');
});

await step('bottom tab bar visible + navigates', async () => {
  await page.goto(route('library'));
  await page.getByTestId('cosmetic-card').first().waitFor();
  const bar = page.locator('nav.tabbar');
  if (!(await bar.isVisible())) throw new Error('tab bar hidden');
  const bb = await bar.boundingBox();
  if (bb.y + bb.height < 844 - 1) throw new Error('tab bar is not at the bottom');
  for (const [name, re] of [['Upload', /\/upload$/], ['Export', /\/export$/], ['Library', /\/library$/]]) {
    await bar.getByRole('link', { name }).click();
    await page.waitForURL(re);
  }
  await bar.getByTestId('tab-more').click();
  await page.getByTestId('more-sheet').waitFor(); await settle(600);
  await shot('m-10-more-sheet');
  await page.getByTestId('more-sheet').getByRole('link', { name: /3D Editor/ }).click();
  await page.waitForURL(/\/editor\//);
  await page.getByTestId('viewport-canvas').waitFor();
  await bar.getByTestId('tab-more').click();
  await page.getByTestId('more-sheet').getByRole('link', { name: /Validate/ }).click();
  await page.waitForURL(/\/validation$/);
  await bar.getByRole('link', { name: 'Dashboard' }).click();
  await page.waitForURL((u) => u.pathname === '/');
});

await step('reduced motion disables animation', async () => {
  const rm = await browser.newContext({ ...phone, reducedMotion: 'reduce' });
  const p = await rm.newPage();
  await p.goto(BASE + '/');
  await p.getByTestId('project-row').first().waitFor();
  const d = await p.evaluate(() => getComputedStyle(document.querySelector('.hero-aurora i')).animationName);
  const dur = await p.evaluate(() => getComputedStyle(document.querySelector('.hero-aurora i')).animationDuration);
  await rm.close();
  if (d !== 'none') throw new Error(`aurora still animated: ${d} ${dur}`);
});

// quick overflow sweeps on other form factors
const SCREENS = ['', 'upload', 'library', 'inspector/cauldron_hat', 'editor/cauldron_hat', 'animation/avatar_state', 'icons/cauldron_hat', 'validation', 'export'];
for (const [label, opts] of [
  ['360x740', { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['820x1180', { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }],
  ['1440x900', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
]) {
  await step(`overflow sweep ${label}`, async () => {
    const c = await browser.newContext(opts);
    const p = await c.newPage();
    const bad = [];
    for (const s of SCREENS) {
      await p.goto(s === '' ? BASE + '/' : route(s));
      await p.waitForLoadState('networkidle').catch(() => {});
      await p.waitForTimeout(s.startsWith('validation') ? 3500 : s.startsWith('editor') || s.startsWith('animation') ? 2200 : 900);
      try { await overflow(p, `${label} /${s}`); } catch (e) { bad.push(e.message); }
      const tag = s === '' ? 'dashboard' : s.split('/')[0];
      if (label !== '1440x900' || ['library', 'editor', 'export', 'animation', 'dashboard'].includes(tag)) await p.screenshot({ path: `${SHOTS}${label === '360x740' ? 's' : label === '820x1180' ? 't' : 'd'}-${tag}.png` });
    }
    await c.close();
    if (bad.length) throw new Error(bad.join(' | '));
  });
}

console.log('problems:', [...new Set(problems)].slice(0, 10));
console.log(`mobile e2e: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);

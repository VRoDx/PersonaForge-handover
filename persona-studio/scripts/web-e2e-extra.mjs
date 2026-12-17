// Extra interaction checks. Usage: PID=<project id> BASE=http://127.0.0.1:8790 node scripts/web-e2e-extra.mjs
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8790';
const pid = process.env.PID;
const SHOTS = new URL('../docs/screenshots/', import.meta.url).pathname;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const settle = (ms = 700) => page.waitForTimeout(ms);
const step = async (n, f) => { try { await f(); console.log('OK  ', n); } catch (e) { console.log('FAIL', n, '-', e.message.split('\n')[0]); } };

await step('viewport click picks a cube', async () => {
  await page.goto(`${BASE}/projects/${pid}/editor/cauldron_hat`);
  await page.getByTestId('viewport-canvas').waitFor();
  await settle(2000);
  await page.getByRole('button', { name: 'Front' }).click();
  await page.getByTestId('toggle-play').click();
  await settle(500);
  const box = await page.getByTestId('viewport-canvas').boundingBox();
  // The framing depends on the viewport aspect ratio, so probe the centre column until a cube is hit.
  for (const fy of [0.34, 0.28, 0.4, 0.22, 0.46, 0.16, 0.52, 0.58]) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * fy);
    await settle(300);
    if (await page.getByTestId('cube-info').count()) break;
  }
  const n = await page.getByTestId('cube-info').count();
  console.log('     cube-info visible after canvas click:', n > 0);
  if (!n) throw new Error('no cube selected');
});

await step('bone eye toggle hides geometry (pixel count drops)', async () => {
  const grab = () => page.evaluate(() => {
    const c = document.querySelector('[data-testid=viewport-canvas]');
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    return Array.from(x.getImageData(0, 0, t.width, t.height).data);
  });
  const a = await grab();
  await page.getByTestId('bone-eye').first().click(); await settle(500);
  const b = await grab();
  let diff = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) diff++;
  console.log('     pixels changed after hiding bone:', diff);
  await page.screenshot({ path: `${SHOTS}06g-editor-bone-hidden.png` });
  await page.getByTestId('bone-eye').first().click();
  if (diff < 2000) throw new Error('hiding did not change the render');
});

await step('variant + Alex switch (dinosaur_overall)', async () => {
  await page.goto(`${BASE}/projects/${pid}/editor/dinosaur_overall`);
  await page.getByTestId('variant-select').waitFor();
  await settle(1500);
  const opts = await page.getByTestId('variant-select').locator('option').allTextContents();
  console.log('     variants:', opts.length, opts[0]);
  await page.getByTestId('variant-select').selectOption({ index: opts.length - 1 }); await settle(800);
  await page.getByRole('button', { name: 'Alex' }).click(); await settle(800);
  await page.screenshot({ path: `${SHOTS}06h-editor-variant-alex.png` });
});

await step('reconstructed texture-only (half_dark_mask) editor', async () => {
  await page.goto(`${BASE}/projects/${pid}/editor/half_dark_mask`);
  await page.getByTestId('viewport-canvas').waitFor();
  await settle(2000);
  await page.screenshot({ path: `${SHOTS}06i-editor-reconstructed.png` });
  await page.goto(`${BASE}/projects/${pid}/editor/flaming_skull_shirt`);
  await settle(1000);
  console.log('     no-geometry text:', (await page.locator('.center-msg').first().innerText().catch(() => 'n/a')).slice(0, 90));
});

await step('animation page for ninja_poses_animation + no-anim cosmetic', async () => {
  await page.goto(`${BASE}/projects/${pid}/animation/ninja_poses_animation`);
  await page.getByTestId('scrubber').waitFor();
  await page.getByTestId('loop-toggle').click();
  await page.getByTestId('play-pause').click(); await settle(1500);
  await page.screenshot({ path: `${SHOTS}07d-animation-ninja-playing.png` });
  await page.goto(`${BASE}/projects/${pid}/animation/cauldron_hat`);
  await settle(800);
  console.log('     no-anim text:', (await page.locator('.center-msg').first().innerText()).slice(0, 60));
});

await step('upload error handling', async () => {
  writeFileSync('/tmp/not-a-persona.zip', 'this is not a zip');
  await page.goto(`${BASE}/projects/${pid}/upload`);
  await page.getByTestId('file-input').setInputFiles('/tmp/not-a-persona.zip');
  await page.getByText(/not-a-persona/).first().waitFor();
  await settle(1500);
  await page.screenshot({ path: `${SHOTS}02b-upload-error.png` });
  console.log('     errbox:', (await page.locator('.errbox').first().innerText().catch(() => 'none')).slice(0, 140));
});

await step('validation: issues-only + pagination + export statuses', async () => {
  await page.goto(`${BASE}/projects/${pid}/validation`);
  await page.getByTestId('val-row').first().waitFor();
  await page.getByTestId('val-next').click(); await settle(1500);
  await page.getByTestId('val-mc').selectOption('1.21.11'); await settle(2500);
  console.log('     rows on page 1 after mc change:', await page.getByTestId('val-row').count());
  await page.getByTestId('validate-all').click(); await settle(8000);
  console.log('     validate-all label:', await page.getByTestId('validate-all').innerText());
  await page.screenshot({ path: `${SHOTS}09b-validation-1.21.11.png`, fullPage: false });
  await page.getByTestId('export-status-table').scrollIntoViewIfNeeded(); await settle(300);
  await page.screenshot({ path: `${SHOTS}09c-validation-export-statuses.png` });
});

console.log('page errors:', [...new Set(errors)].slice(0, 10));
await browser.close();

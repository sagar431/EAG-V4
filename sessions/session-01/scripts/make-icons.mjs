// Render the DevKit icon at each size with a headless browser canvas and save PNGs.
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { findChromium } from './browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src/icons');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
for (const size of [16, 32, 48, 128, 256]) {
  const dataUrl = await page.evaluate((S) => {
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#6366f1');
    g.addColorStop(1, '#a855f7');
    x.fillStyle = g;
    x.beginPath();
    x.roundRect(0, 0, S, S, S * 0.22);
    x.fill();
    // Draw "</>" with strokes so it stays crisp at 16px.
    x.strokeStyle = '#ffffff';
    x.lineCap = 'round';
    x.lineJoin = 'round';
    x.lineWidth = Math.max(1.6, S * 0.095);
    const m = S * 0.5;
    x.beginPath();
    x.moveTo(S * 0.36, S * 0.3); x.lineTo(S * 0.18, m); x.lineTo(S * 0.36, S * 0.7);
    x.moveTo(S * 0.64, S * 0.3); x.lineTo(S * 0.82, m); x.lineTo(S * 0.64, S * 0.7);
    x.moveTo(S * 0.56, S * 0.24); x.lineTo(S * 0.44, S * 0.76);
    x.stroke();
    return c.toDataURL('image/png');
  }, size);
  writeFileSync(join(outDir, `icon-${size}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(`icon-${size}.png`);
}
await browser.close();

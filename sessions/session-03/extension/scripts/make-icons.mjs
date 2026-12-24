// Render the DevKit Agent (Session 03) icon at each size with a headless browser canvas and save PNGs.
// Emerald/teal tile with a white AI sparkle, so it is easy to tell apart from the purple </> DevKit icon.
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
    g.addColorStop(0, '#10b981');
    g.addColorStop(1, '#0e7490');
    x.fillStyle = g;
    x.beginPath();
    x.roundRect(0, 0, S, S, S * 0.22);
    x.fill();
    // A four-point sparkle: curved sides keep it readable at 16px.
    const sparkle = (cx, cy, r) => {
      const k = r * 0.22;
      x.beginPath();
      x.moveTo(cx, cy - r);
      x.quadraticCurveTo(cx + k, cy - k, cx + r, cy);
      x.quadraticCurveTo(cx + k, cy + k, cx, cy + r);
      x.quadraticCurveTo(cx - k, cy + k, cx - r, cy);
      x.quadraticCurveTo(cx - k, cy - k, cx, cy - r);
      x.closePath();
      x.fill();
    };
    x.fillStyle = '#ffffff';
    sparkle(S * 0.44, S * 0.56, S * 0.32);
    if (S >= 32) sparkle(S * 0.76, S * 0.26, S * 0.13);
    else { x.beginPath(); x.arc(S * 0.78, S * 0.24, S * 0.09, 0, Math.PI * 2); x.fill(); }
    return c.toDataURL('image/png');
  }, size);
  writeFileSync(join(outDir, `icon-${size}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(`icon-${size}.png`);
}
await browser.close();

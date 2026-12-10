// End-to-end check: load the unpacked extension in Chromium, open every tool, and run key workflows.
// Usage: npm run test:e2e   (set HEADED=1 to watch, SHOTS=1 to save screenshots to evidence/screenshots)
import { chromium } from 'playwright-core';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChromium } from '../../scripts/browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const ext = join(root, 'src');
const shotsDir = join(root, 'evidence/screenshots');
const profile = mkdtempSync(join(tmpdir(), 'devkit-e2e-'));
const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };

const context = await chromium.launchPersistentContext(profile, {
  executablePath: findChromium(),
  headless: !process.env.HEADED,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-first-run'],
  viewport: { width: 1280, height: 900 },
});

try {
  let [sw] = context.serviceWorkers();
  sw ??= await context.waitForEvent('serviceworker', { timeout: 15000 });
  const id = new URL(sw.url()).host;
  const base = `chrome-extension://${id}/panel.html?tab=1`;
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

  await page.goto(base);
  await page.waitForSelector('.card-link');
  const ids = await page.$$eval('main.home section:last-of-type .card-link', (els) => els.map((e) => e.dataset.tool));
  console.log(`Extension ${id} loaded with ${ids.length} tools.`);
  check(ids.length === 134, `Expected 134 tools on the home page, found ${ids.length}.`);

  // 1. Every tool renders without exceptions or unexpected error boxes.
  // Tools whose built-in sample intentionally demonstrates an error state:
  const expectedErrorUi = new Set(['xml-validator', 'json-validator']);
  for (const tid of ids) {
    errors.length = 0;
    await page.goto(`${base}#tool/${tid}`);
    await page.waitForSelector('.tool-body');
    await page.waitForTimeout(tid.includes('playground') ? 900 : 250);
    const shown = await page.$$eval('.tool-body .error:not([hidden])', (els) => els.map((e) => e.textContent.trim()).filter(Boolean));
    const isEmpty = await page.$eval('.tool-body', (b) => b.children.length === 0);
    if (isEmpty) failures.push(`${tid}: tool body is empty`);
    if (shown.length && !expectedErrorUi.has(tid)) failures.push(`${tid}: error shown on load → ${shown[0].slice(0, 160)}`);
    const real = errors.filter((e) => !/Failed to load resource|ERR_BLOCKED|net::|Content Security Policy|Refused to connect/.test(e));
    if (real.length) failures.push(`${tid}: ${real[0].slice(0, 200)}`);
    if (process.env.SHOTS && ['json-studio', 'regex-tester', 'diff-checker', 'jwt-decoder', 'color-picker', 'cron-helper', 'code-to-image', 'subnet-calculator', 'contrast-checker', 'html-css-js-playground'].includes(tid)) {
      mkdirSync(shotsDir, { recursive: true });
      await page.screenshot({ path: join(shotsDir, `${tid}.png`), fullPage: false });
    }
  }

  // 2. Search, smart paste and favorites.
  await page.goto(base);
  await page.fill('#search', 'jwt');
  await page.waitForTimeout(200);
  const results = await page.$$eval('main.home .card-link strong', (els) => els.map((e) => e.textContent));
  check(results[0]?.startsWith('JWT'), `Search "jwt" should rank a JWT tool first, got ${results[0]}`);
  await page.fill('#search', '');
  await page.fill('.smart-input', '{"a":1,"b":[1,2]}');
  await page.waitForTimeout(300);
  const sug = await page.$$eval('.suggestion strong', (els) => els.map((e) => e.textContent));
  check(sug.includes('JSON Studio'), `Smart paste should suggest JSON Studio for JSON, got ${sug.join(', ')}`);
  await page.fill('.smart-input', '*/5 * * * *');
  await page.waitForTimeout(300);
  check((await page.$$eval('.suggestion strong', (els) => els.map((e) => e.textContent))).includes('Cron Expression Helper'), 'Smart paste should detect cron');
  if (process.env.SHOTS) { await page.fill('.smart-input', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc'); await page.waitForTimeout(300); await page.screenshot({ path: join(shotsDir, 'home.png') }); }

  // 3. Functional workflows through the real UI.
  const io = async (tid, input) => {
    await page.goto(`${base}#tool/${tid}`);
    await page.waitForSelector('.tool-body textarea');
    const ta = page.locator('.tool-body .input-pane textarea').first();
    await ta.fill(input);
    await page.waitForTimeout(400);
    return page.locator('.tool-body .output textarea').first().inputValue();
  };
  check((await io('json-formatter', '{"b":1,"a":2}')) === '{\n  "b": 1,\n  "a": 2\n}', 'JSON Formatter output');
  check((await io('base64-encoder', 'hello')) === 'aGVsbG8=', 'Base64 Encoder output');
  check((await io('camel-case', 'hello big world')) === 'helloBigWorld', 'camelCase output');
  check((await io('url-cleaner', 'https://a.com/x?id=1&utm_source=n&fbclid=2')) === 'https://a.com/x?id=1', 'URL Cleaner output');
  check((await io('sql-formatter', 'select a,b from t where x=1')).includes('SELECT\n  a,\n  b\nFROM'), 'SQL Formatter uses vendored sql-formatter');
  check((await io('yaml-json', 'a: 1\nb: [x, y]')).includes('"b": [\n    "x",'), 'YAML → JSON uses vendored js-yaml');

  // Regex tester highlights matches.
  await page.goto(`${base}#tool/regex-tester`);
  await page.waitForSelector('.regex-view mark');
  check((await page.$$('.regex-view mark')).length === 3, 'Regex tester should highlight 3 sample matches');

  // JWT decoder: the generated sample verifies.
  await page.goto(`${base}#tool/jwt-decoder`);
  await page.waitForSelector('.status.ok');
  await page.waitForTimeout(400);
  check((await page.textContent('.tool-body')).includes('Signature verified with HS256'), 'JWT sample signature should verify');

  // Playground runs code in the sandbox and blocks the network.
  await page.goto(`${base}#tool/javascript-playground`);
  await page.waitForTimeout(2500);
  const consoleText = await page.textContent('.console');
  check(/Amount due: 2098/.test(consoleText), `JS playground should print results, got: ${consoleText.slice(0, 200)}`);
  check(/Network is blocked/.test(consoleText), 'Sandbox must block fetch()');

  // TOTP produces a 6-digit code and QR.
  await page.goto(`${base}#tool/totp-generator`);
  await page.waitForTimeout(1500);
  check(/^\d{3} \d{3}$/.test((await page.textContent('.totp-code')).trim()), 'TOTP should show a 6-digit code');
  check(!!(await page.$('.qr svg')), 'TOTP should render a QR code');

  // Favorites persist across reloads.
  await page.goto(base);
  await page.click('.card:has([data-tool="uuid-generator"]) .fav');
  await page.reload();
  await page.waitForSelector('.card-link');
  check(await page.$eval('.card:has([data-tool="uuid-generator"]) .fav', (b) => b.getAttribute('aria-pressed') === 'true'), 'Favorite should persist');

  // Context-menu inbox: simulate the background writing selected text.
  await page.evaluate(() => chrome.storage.session.set({ inbox: { text: '1700000000', tool: null, at: Date.now() } }));
  await page.waitForTimeout(500);
  check((await page.inputValue('.smart-input')) === '1700000000', 'Selected text should arrive in Smart paste');
  check((await page.$$eval('.suggestion strong', (els) => els.map((e) => e.textContent))).includes('Timestamp Converter'), 'Inbox text should suggest Timestamp Converter');
  await page.evaluate(() => chrome.storage.session.set({ inbox: { text: 'aGVsbG8=', tool: 'base64-decoder', at: Date.now() } }));
  await page.waitForTimeout(700);
  check(page.url().endsWith('#tool/base64-decoder') && (await page.locator('.tool-body .output textarea').first().inputValue()) === 'hello', 'Context menu tool routing should decode the selection');

  // Side-panel width layout.
  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto(`chrome-extension://${id}/panel.html#tool/diff-checker`);
  await page.waitForSelector('.diff');
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'Side-panel layout should not scroll horizontally');
  if (process.env.SHOTS) {
    await page.screenshot({ path: join(shotsDir, 'side-panel-diff.png') });
    await page.goto(`chrome-extension://${id}/panel.html`);
    await page.waitForSelector('.card-link');
    await page.screenshot({ path: join(shotsDir, 'side-panel-home.png') });
  }
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n${failures.length} failure(s):`);
  for (const f of failures) console.error(` ✗ ${f}`);
  process.exit(1);
}
console.log('✓ All end-to-end checks passed.');

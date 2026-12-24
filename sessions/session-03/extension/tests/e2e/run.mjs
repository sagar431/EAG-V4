// End-to-end check: load the unpacked extension in Chromium, open every tool, and run key workflows.
// Usage: npm run test:e2e   (set HEADED=1 to watch, SHOTS=1 to save screenshots to evidence/screenshots)
import { chromium } from 'playwright-core';
import { mkdtempSync, rmSync, mkdirSync, readFileSync } from 'node:fs';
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
  check(ids.length === 156, `Expected 156 tools on the home page, found ${ids.length}.`);

  // Every catalog card loads a nonempty local pictogram in Chromium.
  await page.waitForFunction(() => {
    const icons = [...document.querySelectorAll('main.home section:last-of-type .card-link .tool-symbol svg')];
    return icons.length === 156 && icons.every(icon => icon.getBBox().width > 0);
  });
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
    if (process.env.SHOTS && ['json-studio', 'regex-tester', 'diff-checker', 'jwt-decoder', 'color-picker', 'cron-helper', 'code-to-image', 'subnet-calculator', 'contrast-checker', 'html-css-js-playground','csv-charts','markdown-editor','gradient-generator','qr-code-generator'].includes(tid)) {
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

  // Generated fixtures go through the file picker and the actual download path.
  const tool = async tid => {
    await page.goto(base+'#tool/'+tid);
    await page.waitForSelector('.tool-body');
  };
  const {PDFDocument} = await import('../../src/vendor/pdf-lib.mjs');
  const pdfFixture = async (name,n) => {
    const doc=await PDFDocument.create();
    for(let i=0;i<n;i++) doc.addPage([240,320]).drawText(name+' page '+(i+1),{x:20,y:210});
    return {name:name+'.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};
  };
  const a=await pdfFixture('First',1), b=await pdfFixture('Second',2);
  await tool('merge-pdf');
  await page.locator('.tool-body input[type=file]').setInputFiles([a,b]);
  await page.getByText('2 file(s) ready',{exact:true}).waitFor();
  const pdfDownload=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save PDF',exact:true}).click();
  const merged = await PDFDocument.load(readFileSync(await (await pdfDownload).path()));
  check(merged.getPageCount()===3,'Merged download must contain all three pages');
  await tool('organize-pdf');
  await page.locator('.tool-body input[type=file]').setInputFiles(b);
  await page.getByAltText('Page 2').waitFor();
  if(process.env.SHOTS) await page.screenshot({path:join(shotsDir,'organize-pdf.png')});

  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=960;c.height=540;const g=c.getContext('2d');
    const gradient=g.createLinearGradient(0,0,960,540);gradient.addColorStop(0,'#17495a');gradient.addColorStop(1,'#e2b47d');
    g.fillStyle=gradient;g.fillRect(0,0,960,540);g.fillStyle='white';g.font='36px sans-serif';g.fillText('DevKit image fixture',60,100);
    return c.toDataURL().split(',')[1];
  });
  const original=Buffer.from(png,'base64');
  await tool('image-compressor');
  await page.locator('.tool-body input[type=file]').setInputFiles({name:'gradient.png',mimeType:'image/png',buffer:original});
  await page.getByLabel('Max width',{exact:true}).fill('480');
  await page.getByRole('button',{name:'Process images'}).click();
  await page.getByText('1 image(s) ready',{exact:true}).waitFor();
  const compressed=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download',exact:true}).click();
  check(readFileSync(await (await compressed).path()).length < original.length,'Compressed fixture should shrink');
  if(process.env.SHOTS) await page.screenshot({path:join(shotsDir,'image-compressor.png')});

  await tool('unit-converter');
  await page.getByLabel('From unit',{exact:true}).selectOption('km');
  check(await page.locator('tr').filter({has:page.getByRole('rowheader',{name:'m',exact:true})}).innerText().then(s=>s.includes('1000')),'1 km should be 1000 m');
  await tool('invoice-generator');
  await page.getByLabel('qty',{exact:true}).fill('2');
  await page.getByLabel('rate',{exact:true}).fill('125.25');
  await page.getByLabel('tax',{exact:true}).fill('18');
  check((await page.locator('.invoice-preview tr').last().innerText()).includes('295.59'),'Invoice total with 18% tax');
  await tool('qr-code-generator');
  await page.getByLabel('Value',{exact:true}).fill('DevKit QR fixture');
  const qrDownload=page.waitForEvent('download');
  await page.getByRole('button',{name:'Download SVG'}).click();
  check(readFileSync(await (await qrDownload).path(),'utf8').includes('<path'),'QR export contains a module path');

  await tool('csv-studio');
  const csv='id,value\n'+Array.from({length:50000},(_,i)=>i+','+(i*2)).join('\n');
  await page.getByRole('button',{name:'Open CSV or TSV'}).locator('input').setInputFiles({name:'rows.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await page.getByText('50000 of 50000 rows',{exact:true}).waitFor();
  check(await page.locator('.csv-scroll tbody tr').count()<30,'CSV Studio should virtualize its table');
  await page.locator('.csv-scroll').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await page.locator('.csv-scroll').getByText('49999',{exact:true}).waitFor();

  await tool('split-pdf');
  await page.locator('.tool-body input[type=file]').setInputFiles(b);
  await page.getByText('1 file(s) ready',{exact:true}).waitFor();
  await page.getByLabel('Split by',{exact:true}).selectOption('Every page');
  const partsDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Download ZIP'}).click();
  const zip = readFileSync(await (await partsDownload).path());
  check(zip.readUInt16LE(zip.length-12)===2,'Split PDF archive contains two parts');

  await tool('sign-pdf');
  await page.locator('.tool-body input[accept="application/pdf,.pdf"]').setInputFiles(b);
  await page.locator('.signature-page canvas').waitFor();
  await page.locator('.signature-page canvas').click({position:{x:45,y:75}});
  const signedDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Save PDF',exact:true}).click();
  const signed = await PDFDocument.load(readFileSync(await (await signedDownload).path()));
  check(signed.getPageCount()===2 && signed.getPage(0).node.Resources().get(
    (await import('../../src/vendor/pdf-lib.mjs')).PDFName.of('XObject')
  )!==undefined,'Signed PDF contains an image resource');

  await tool('remove-background');
  const readbackWarnings = [];
  const onReadback = message => {
    if (message.text().includes('willReadFrequently')) readbackWarnings.push(message.text());
  };
  page.on('console', onReadback);
  const pixelReads = () => page.evaluate(() => window.backgroundPixelReads);
  await page.evaluate(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const read = prototype.getImageData;
    window.backgroundPixelReads = 0;
    prototype.getImageData = function (...args) {
      window.backgroundPixelReads++;
      return read.apply(this,args);
    };
    window.restorePixelReader = () => { prototype.getImageData = read; };
  });
  await page.locator('.tool-body input[type=file]').setInputFiles({name:'background.png',mimeType:'image/png',buffer:original});
  const preview = page.locator('.image-preview canvas');
  await preview.waitFor();
  check(await preview.evaluate(c => c.getContext('2d').getContextAttributes().willReadFrequently), 'Color picker canvas should optimize pixel reads');
  for (const x of [8,16,24,8]) await preview.click({position:{x,y:8}});
  const pickedColor = await page.getByLabel('Background color',{exact:true}).inputValue();
  await page.getByRole('button',{name:'Remove background',exact:true}).click();
  await page.getByText('Background removed',{exact:true}).waitFor();
  await preview.click({position:{x:8,y:8}});
  check(await page.getByLabel('Background color',{exact:true}).inputValue()===pickedColor, 'Color picking after removal should sample the original');
  check(readbackWarnings.length===0,'Repeated color picking should avoid Canvas2D readback warnings');
  check(await pixelReads() === 1, 'Background removal should read pixels only once per loaded image');
  await page.evaluate(() => window.restorePixelReader());
  await page.locator('.tool-body input[type=file]').setInputFiles(join(root,'evidence/fixtures/background-demo.svg'));
  await page.getByText('background-demo.svg',{exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector('.image-preview canvas')?.width===440);
  await page.getByRole('button',{name:'Remove background',exact:true}).click();
  await page.getByText('Background removed',{exact:true}).waitFor();
  async function exportedAlpha() {
    const event=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download image',exact:true}).click();
    const bytes=readFileSync(await (await event).path()).toString('base64');
    return page.evaluate(async base64=>{
      const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
      const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);
      return [[20,20],[115,190]].map(([x,y])=>g.getImageData(x,y,1,1).data[3]);
    },bytes);
  }
  check(JSON.stringify(await exportedAlpha())==='[0,255]','Export should preserve the white camera body and clear its white surroundings');
  await page.getByLabel('Preview action',{exact:true}).selectOption('Restore object');
  const frame=await preview.boundingBox();
  await preview.click({position:{x:20*frame.width/440,y:20*frame.height/360}});
  check(JSON.stringify(await exportedAlpha())==='[255,255]','Restore brush should put the original opaque pixels into the export');
  page.off('console', onReadback);

  // Images dragged from a web page arrive as a URL (uri-list/html), not as a file.
  await tool('remove-background');
  await page.evaluate((b64) => {
    const dt = new DataTransfer();
    const u = 'data:image/png;base64,' + b64;
    dt.setData('text/uri-list', u);
    dt.setData('text/html', `<img src="${u}">`);
    document.querySelector('.tool-body .dropzone').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, original.toString('base64'));
  await page.locator('.image-preview canvas').waitFor();
  check(await page.locator('.image-preview canvas').evaluate((c) => c.width) > 0, 'Dragging an image from a web page should load it');

  await tool('screenshot-studio');
  await page.locator('.tool-body input[type=file]').setInputFiles({name:'studio.png',mimeType:'image/png',buffer:original});
  const studioCanvas=page.locator('.image-preview canvas');
  await studioCanvas.waitFor();
  await page.getByLabel('Annotation',{exact:true}).selectOption('Crop');
  const box=await studioCanvas.boundingBox();
  await page.mouse.move(box.x+20,box.y+20);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*.65,box.y+box.height*.60);
  await page.mouse.up();
  const cropped=await studioCanvas.evaluate(c=>c.width);
  check(cropped>0 && cropped<960,'Studio crop should change the pixel dimensions');
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  check(await studioCanvas.evaluate(c=>c.width)===960,'Undo should restore original image');
  await page.getByRole('button',{name:'Redo',exact:true}).click();
  check(await studioCanvas.evaluate(c=>c.width)===cropped,'Redo should restore crop');

  await tool('markdown-editor');
  await page.getByRole('textbox',{name:'Markdown',exact:true}).fill('# Local notes\n\n- [x] Reviewed\n\n<img src="https://example.invalid/image">');
  await page.locator('.markdown-preview h1').filter({hasText:'Local notes'}).waitFor();
  check(await page.locator('.markdown-preview img').count()===0,'Preview must remove remote images');
  check(await page.locator('.markdown-preview input:checked').count()===1,'Preview should retain task lists');

  await page.goto(base);
  await page.evaluate(async () => {
    const transfer=new DataTransfer();
    transfer.items.add(new File(['City,Count\nDelhi,4'],'sample.csv',{type:'text/csv'}));
    document.querySelector('main.home').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
  });
  await page.locator('.suggestion').filter({hasText:'CSV Studio'}).click();
  await page.getByText('1 of 1 rows',{exact:true}).waitFor();
  check((await page.locator('.csv-scroll tbody').innerText()).includes('Delhi'),'Home drop carries file to CSV Studio');

  // DevKit Agent against a mocked OpenRouter (no key, no network): tool call, streamed answer, retry, Vertex routing.
  {
    const sseBody = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
    const text = (s, provider = 'Google') => sseBody([...s.match(/[\s\S]{1,12}/g).map((p) => ({ provider, choices: [{ index: 0, delta: { content: p } }] })), { provider, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 300, completion_tokens: 40, cost: 0 } }]);
    const final = JSON.stringify({ answer: 'The next minor version is 1.5.0.', result: '1.5.0', tools_used: ['semver'] });
    let scenario = 'ok';
    const bodies = [];
    await context.route('https://openrouter.ai/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' } });
      const body = req.postDataJSON();
      bodies.push(body);
      const hasTool = body.messages.some((m) => m.role === 'tool');
      const retrying = body.messages.at(-1).role === 'user' && /rejected/.test(body.messages.at(-1).content);
      let out;
      if (!hasTool) out = sseBody([{ provider: 'Google', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'semver', arguments: '{"operation":"bump","version":"1.4.2","other":"minor"}' } }] } }] }, { provider: 'Google', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 900, completion_tokens: 20 } }]);
      else if (scenario === 'retry' && !retrying) out = text('```json\n' + final + '\n```');
      else out = text(final);
      await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: out });
    });
    await page.evaluate(() => chrome.storage.local.set({ openrouterKey: 'sk-or-mock-key-0000' }));
    for (const s of ['ok', 'retry']) {
      scenario = s;
      bodies.length = 0;
      await tool('devkit-agent');
      await page.getByText('Key saved in this browser').waitFor({ state: 'attached' });
      await page.getByRole('textbox', { name: 'Task' }).fill('What is the next minor version after 1.4.2?');
      await page.getByRole('button', { name: 'Run agent' }).click();
      await page.locator('.agent-answer').waitFor({ timeout: 10000 });
      check((await page.textContent('.agent-answer')).includes('1.5.0'), `Agent (${s}) should show the validated answer`);
      check((await page.textContent('.agent-steps')).includes('semver'), `Agent (${s}) should show the tool step`);
      check((await page.textContent('.tool-body')).includes(s === 'ok' ? 'Valid JSON on first try' : 'Valid JSON after 1 retry'), `Agent (${s}) JSON badge`);
      check((await page.textContent('.tool-body')).includes('Vertex ✓'), `Agent (${s}) should confirm the Vertex route`);
      check(bodies.length === (s === 'ok' ? 2 : 3), `Agent (${s}) should make ${s === 'ok' ? 2 : 3} model calls, made ${bodies.length}`);
      check(bodies.every((b) => b.stream === true && JSON.stringify(b.provider) === '{"only":["google-vertex"],"allow_fallbacks":false,"require_parameters":true}'), 'Every request must stream and be Vertex-only');
      check(bodies.every((b) => !JSON.stringify(b).includes('sk-or-mock-key')), 'The key must never appear in a request body');
      if (process.env.SHOTS && s === 'retry') await page.screenshot({ path: join(shotsDir, 'devkit-agent.png'), fullPage: true });
    }
    await context.unroute('https://openrouter.ai/**');
    await page.evaluate(() => chrome.storage.local.remove('openrouterKey'));
  }

  // Session 3: web tools, reasoning chain, Allow button, export, watches and the background alarm (all mocked).
  {
    const sseBody = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
    const ghUrl = 'https://api.github.com/repos/sagar431/EAG-V4';
    const webHits = [];
    await context.route('https://api.github.com/**', (route) => { webHits.push(route.request().url()); return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ stargazers_count: 7 }) }); });
    await context.route('https://openrouter.ai/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST' } });
      const body = req.postDataJSON();
      const toolMsg = body.messages.filter((m) => m.role === 'tool').at(-1);
      let out;
      if (!toolMsg) {
        out = sseBody([
          { provider: 'Google', choices: [{ index: 0, delta: { content: 'Thought: I need the current star count from the GitHub API.' } }] },
          { provider: 'Google', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'fetch_json', arguments: JSON.stringify({ url: ghUrl, json_path: '$.stargazers_count' }) } }] } }] },
          { provider: 'Google', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage: { prompt_tokens: 900, completion_tokens: 30 } },
        ]);
      } else {
        const final = JSON.stringify({ answer: 'I need permission to read api.github.com. Click Allow, then run again.', result: '', tools_used: ['fetch_json'] });
        out = sseBody([{ provider: 'Google', choices: [{ index: 0, delta: { content: final } }] }, { provider: 'Google', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 40 } }]);
      }
      await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: out });
    });
    const seeded = { id: 'wseed1', label: 'Seeded watch', url: ghUrl, json_path: '$.stargazers_count', condition: 'above', threshold: 9, interval_minutes: 5, status: 'active', last_value: 7, last_checked: new Date().toISOString(), failures: 0 };
    await page.evaluate((w) => chrome.storage.local.set({ openrouterKey: 'sk-or-mock-key-0000', watches: [w] }), seeded);
    await tool('devkit-agent');
    await page.getByText('Seeded watch').waitFor();
    check((await page.textContent('.agent-watches')).includes('above 9'), 'Watches list shows the condition');
    await page.getByRole('textbox', { name: 'Task' }).fill('Check the GitHub repo sagar431/EAG-V4 and alert me when it reaches 10 stars.');
    await page.getByRole('button', { name: 'Run agent' }).click();
    await page.locator('.agent-answer').waitFor({ timeout: 10000 });
    check((await page.textContent('.agent-step.thought')).includes('Thought: I need the current star count'), 'Thought line is shown');
    check(await page.getByRole('button', { name: 'Allow api.github.com' }).count() === 1, 'needs_permission shows an Allow button');
    check(webHits.length === 0, 'No web request is made before the site is allowed');
    check((await page.textContent('.agent-steps')).includes('needs_permission'), 'The permission error is shown in the tool result');
    const md = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export log (.md)' }).click();
    const mdText = readFileSync(await (await md).path(), 'utf8');
    check(mdText.includes('## Iteration 1') && mdText.includes('fetch_json') && mdText.includes('## Final answer'), 'Exported log has iterations, tool and final answer');
    check(!mdText.includes('sk-or-mock-key'), 'Exported log never contains the key');
    const js = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    check(JSON.parse(readFileSync(await (await js).path(), 'utf8')).format === 'devkit-agent-log/1', 'JSON export downloads');
    if (process.env.SHOTS) await page.screenshot({ path: join(shotsDir, 'devkit-agent-session3.png'), fullPage: true });
    await page.locator('.agent-watch').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('.agent-watch.cancelled').waitFor();
    // Background service worker: a due alarm runs checkWatch; without host permission the watch stops with an error.
    const bg = { ...seeded, id: 'wbg1', label: 'Background watch' };
    await page.evaluate((w) => chrome.storage.local.set({ watches: [w] }), bg);
    await sw.evaluate(() => chrome.alarms.create('watch:wbg1', { when: Date.now() + 200 }));
    let bgStatus = null;
    for (let i = 0; i < 60 && bgStatus?.status !== 'error'; i++) {
      await page.waitForTimeout(250);
      bgStatus = await page.evaluate(() => chrome.storage.local.get('watches').then((s) => s.watches?.[0]));
    }
    check(bgStatus?.status === 'error' && /permission/.test(bgStatus.last_error ?? ''), `Background alarm should run checkWatch and stop without permission, got ${JSON.stringify(bgStatus)}`);
    await context.unroute('https://openrouter.ai/**');
    await context.unroute('https://api.github.com/**');
    await page.evaluate(() => chrome.storage.local.remove(['openrouterKey', 'watches']));
  }

  // Side-panel width layout.
  await page.setViewportSize({ width: 400, height: 800 });
  for (const tid of ['devkit-agent','screenshot-studio','image-compressor','image-converter','resize-crop','exif-viewer','remove-background','merge-pdf','split-pdf','organize-pdf','images-to-pdf','watermark-page-numbers','sign-pdf','csv-studio','csv-charts','word-counter','markdown-editor','gradient-generator','password-generator','qr-code-generator','unit-converter','invoice-generator']) {
    await tool(tid);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),tid+' must fit a 400px panel');
  }
  await page.goto(`chrome-extension://${id}/panel.html#tool/diff-checker`);
  await page.waitForSelector('.diff');
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'Side-panel layout should not scroll horizontally');
  if (process.env.SHOTS) {
    await page.screenshot({ path: join(shotsDir, 'side-panel-diff.png') });
    await page.goto(`chrome-extension://${id}/panel.html`);
    await page.waitForSelector('.card-link');
    await page.screenshot({ path: join(shotsDir, 'side-panel-home.png') });
    await page.getByRole('tab',{name:'PDF',exact:true}).click();
    await page.locator('main.home .card-link').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shotsDir, 'side-panel-pdf-tools.png') });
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

// Image tools: code screenshots, favicons, app icons, sprite sheets, placeholders, Base64 and OG images.
import { h, debounce, download, toast, readFileAsDataUrl, loadImage, canvasToBlob, formatBytes, readFileAsBytes } from '../ui/dom.js';
import { output, errorBox, options, input, button, notice, kvTable, field, textarea, select, segmented, checkbox, fileDrop, dataTable } from '../ui/components.js';
import { createZip, createIco, hexRows, findBytes, inspectBytes } from '../lib/binary.js';
import { sniffMime } from '../lib/encoding.js';

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// ---- Lightweight syntax highlighter for Code to Image ----
const KEYWORDS = {
  javascript: 'const let var function return if else for while do switch case break continue new class extends import from export default async await try catch finally throw typeof instanceof in of this super null undefined true false yield delete void',
  typescript: 'const let var function return if else for while do switch case break continue new class extends implements interface type enum import from export default async await try catch finally throw typeof instanceof in of this super null undefined true false readonly public private protected as keyof',
  python: 'def return if elif else for while in not and or is import from as class try except finally raise with lambda yield pass break continue None True False async await global nonlocal self',
  go: 'func return if else for range switch case break continue package import type struct interface map chan go defer select var const nil true false',
  rust: 'fn let mut return if else for while loop match break continue struct enum impl trait pub use mod crate self Self where as ref move async await true false None Some Ok Err',
  java: 'public private protected class interface extends implements static final void return if else for while do switch case break continue new try catch finally throw throws import package this super null true false int long double boolean String',
  sql: 'SELECT FROM WHERE AND OR NOT IN IS NULL JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER HAVING LIMIT OFFSET INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER DROP AS DISTINCT COUNT SUM AVG MIN MAX CASE WHEN THEN ELSE END WITH UNION ALL',
  bash: 'if then else elif fi for in do done while case esac function return export local echo cd ls sudo git npm',
  css: 'important',
  json: 'true false null',
};
const THEMES = {
  'Midnight': { bg1: '#0f172a', bg2: '#312e81', win: '#0b1020', text: '#e2e8f0', kw: '#c084fc', str: '#86efac', num: '#fbbf24', com: '#64748b', fn: '#7dd3fc', punct: '#94a3b8' },
  'Sunset': { bg1: '#f97316', bg2: '#db2777', win: '#1c1917', text: '#fafaf9', kw: '#fb7185', str: '#fde68a', num: '#fdba74', com: '#78716c', fn: '#a5f3fc', punct: '#d6d3d1' },
  'Ocean': { bg1: '#0891b2', bg2: '#1e3a8a', win: '#082f49', text: '#e0f2fe', kw: '#5eead4', str: '#bef264', num: '#fda4af', com: '#64748b', fn: '#93c5fd', punct: '#7dd3fc' },
  'Paper': { bg1: '#e5e7eb', bg2: '#cbd5e1', win: '#ffffff', text: '#1f2937', kw: '#7c3aed', str: '#047857', num: '#b45309', com: '#9ca3af', fn: '#1d4ed8', punct: '#6b7280' },
  'Mono': { bg1: '#111111', bg2: '#3f3f46', win: '#18181b', text: '#fafafa', kw: '#ffffff', str: '#a1a1aa', num: '#d4d4d8', com: '#52525b', fn: '#e4e4e7', punct: '#71717a' },
};

export function tokenizeCode(code, lang) {
  const kw = new Set((KEYWORDS[lang] ?? KEYWORDS.javascript).split(' ').map((k) => (lang === 'sql' ? k.toUpperCase() : k)));
  const lineComment = ['python', 'bash'].includes(lang) ? '#' : lang === 'sql' ? '--' : '//';
  const re = new RegExp([
    `(${lineComment.replace(/[/]/g, '\\/')}[^\\n]*)`,
    lang !== 'python' && lang !== 'bash' && lang !== 'json' ? '(\\/\\*[\\s\\S]*?\\*\\/)' : '(?!x)x',
    '("(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\'|`(?:\\\\.|[^`\\\\])*`)',
    '(\\b\\d+(?:\\.\\d+)?\\b|\\b0x[0-9a-fA-F]+\\b)',
    '([A-Za-z_$][\\w$]*)(?=\\s*\\()',
    '([A-Za-z_$][\\w$-]*)',
    '(\\s+)',
    '([^\\sA-Za-z0-9_$])',
  ].join('|'), 'g');
  const tokens = [];
  let m;
  while ((m = re.exec(code))) {
    if (m[1] || m[2]) tokens.push({ t: 'com', v: m[0] });
    else if (m[3]) tokens.push({ t: 'str', v: m[0] });
    else if (m[4]) tokens.push({ t: 'num', v: m[0] });
    else if (m[5]) tokens.push({ t: kw.has(lang === 'sql' ? m[5].toUpperCase() : m[5]) ? 'kw' : 'fn', v: m[0] });
    else if (m[6]) tokens.push({ t: kw.has(lang === 'sql' ? m[6].toUpperCase() : m[6]) ? 'kw' : 'text', v: m[0] });
    else if (m[7]) tokens.push({ t: 'ws', v: m[0] });
    else tokens.push({ t: 'punct', v: m[0] });
  }
  return tokens;
}

function drawCode(canvas, { code, lang, theme, title, padding, fontSize, lineNumbers, scale, windowControls, background }) {
  const th = THEMES[theme];
  const ctx = canvas.getContext('2d');
  const font = `${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.font = font;
  const lines = code.replace(/\t/g, '  ').split('\n');
  const lh = Math.round(fontSize * 1.6);
  const charW = ctx.measureText('M').width;
  const gutter = lineNumbers ? Math.ceil(String(lines.length).length * charW + 24) : 0;
  const maxChars = Math.max(20, ...lines.map((l) => l.length));
  const winW = Math.ceil(maxChars * charW + gutter + 48);
  const head = windowControls ? 44 : 16;
  const winH = head + lines.length * lh + 28;
  const W = winW + padding * 2;
  const H = winH + padding * 2;
  canvas.width = W * scale;
  canvas.height = H * scale;
  canvas.style.width = `${Math.min(W, 900)}px`;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (background) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, th.bg1);
    g.addColorStop(1, th.bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  } else ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = th.win;
  ctx.beginPath();
  ctx.roundRect(padding, padding, winW, winH, 12);
  ctx.fill();
  ctx.restore();
  if (windowControls) {
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(padding + 20 + i * 20, padding + 22, 6, 0, Math.PI * 2); ctx.fill(); });
    if (title) { ctx.fillStyle = th.com; ctx.font = `${Math.round(fontSize * 0.85)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(title, padding + winW / 2, padding + 27); ctx.textAlign = 'left'; }
  }
  ctx.font = font;
  ctx.textBaseline = 'alphabetic';
  const tokens = tokenizeCode(code.replace(/\t/g, '  '), lang);
  let x0 = padding + 24 + gutter;
  let x = x0;
  let lineNo = 0;
  const baseY = padding + head + fontSize + 4;
  const drawLineNo = (n) => { if (!lineNumbers) return; ctx.fillStyle = th.com; ctx.textAlign = 'right'; ctx.fillText(String(n + 1), padding + gutter, baseY + n * lh); ctx.textAlign = 'left'; };
  drawLineNo(0);
  for (const tok of tokens) {
    const parts = tok.v.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) { lineNo++; x = x0; drawLineNo(lineNo); }
      if (!part) return;
      ctx.fillStyle = th[tok.t] ?? th.text;
      ctx.fillText(part, x, baseY + lineNo * lh);
      x += ctx.measureText(part).width;
    });
  }
}

function ico(size, png) { return { size, png }; }

/** Draw a letter or image into a square canvas. */
function renderIcon(size, { img, letter, bg, fg, radius, padding, font }) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const r = (radius / 100) * size;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, r);
  ctx.clip();
  if (bg !== 'transparent') { ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size); }
  const pad = (padding / 100) * size;
  if (img) {
    const s = Math.min((size - pad * 2) / img.width, (size - pad * 2) / img.height);
    const w = img.width * s; const hh = img.height * s;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (size - w) / 2, (size - hh) / 2, w, hh);
  } else {
    ctx.fillStyle = fg;
    ctx.font = `700 ${Math.round((size - pad * 2) * 0.72)}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, size / 2, size / 2 + size * 0.04);
  }
  return c;
}

function iconDesigner(root, { onrender }) {
  const state = { img: null, letter: 'D', bg: '#4f46e5', fg: '#ffffff', radius: 22, padding: 12, font: 'system-ui, sans-serif' };
  const preview = h('div.icon-previews');
  const letter = input({ value: 'D', label: 'Letter or emoji', oninput: debounce(() => { state.letter = letter.value || ' '; state.img = null; draw(); }, 100) });
  letter.classList.add('narrow');
  const bg = h('input', { type: 'color', value: state.bg, 'aria-label': 'Background', oninput: () => { state.bg = bg.value; draw(); } });
  const transparent = checkbox('Transparent background', { onchange: () => draw() });
  const fg = h('input', { type: 'color', value: state.fg, 'aria-label': 'Foreground', oninput: () => { state.fg = fg.value; draw(); } });
  const radius = h('input', { type: 'range', min: 0, max: 50, value: state.radius, 'aria-label': 'Corner radius', oninput: () => { state.radius = Number(radius.value); draw(); } });
  const pad = h('input', { type: 'range', min: 0, max: 35, value: state.padding, 'aria-label': 'Padding', oninput: () => { state.padding = Number(pad.value); draw(); } });
  const font = select([['system-ui, sans-serif', 'Sans'], ['Georgia, serif', 'Serif'], ['ui-monospace, monospace', 'Mono'], ['"Apple Color Emoji","Segoe UI Emoji",sans-serif', 'Emoji']], { onchange: () => { state.font = font.value; draw(); }, label: 'Font' });
  const opts = () => ({ ...state, bg: transparent.input.checked ? 'transparent' : state.bg });
  function draw() {
    preview.replaceChildren(...[16, 32, 64, 128].map((s) => { const c = renderIcon(s * 2, opts()); c.style.width = `${s}px`; c.style.height = `${s}px`; return h('figure', c, h('figcaption', `${s}px`)); }));
    onrender?.();
  }
  root.append(fileDrop({ accept: 'image/*', label: 'Drop a logo (PNG, SVG, JPG) or use a letter below', onfiles: async ([f]) => { state.img = await loadImage(await readFileAsDataUrl(f)); draw(); } }),
    h('div.options', h('label.inline', h('span', 'Letter'), letter), font, h('label.inline', h('span', 'Background'), bg), transparent, h('label.inline', h('span', 'Color'), fg), h('label.inline', h('span', 'Radius'), radius), h('label.inline', h('span', 'Padding'), pad)), preview);
  draw();
  return { render: (size) => renderIcon(size, opts()) };
}

export default [
  {
    id: 'code-to-image', name: 'Code to Image', category: 'Images', tags: ['text'], description: 'Beautiful highlighted code screenshots for slides and posts', keywords: 'code screenshot image carbon snippet png share',
    render(root) {
      const canvas = h('canvas.code-canvas');
      const code = textarea({ rows: 10, value: "async function getInvoice(id) {\n  // Fetch an invoice and fail loudly\n  const res = await fetch(`/api/invoices/${id}`);\n  if (!res.ok) throw new Error(`HTTP ${res.status}`);\n  return res.json();\n}\n\nconst total = items.reduce((sum, i) => sum + i.price * 1.18, 0);", label: 'Code', oninput: debounce(() => draw(), 200) });
      const lang = select(Object.keys(KEYWORDS), { value: 'javascript', onchange: () => draw(), label: 'Language' });
      const theme = select(Object.keys(THEMES), { onchange: () => draw(), label: 'Theme' });
      const title = input({ value: 'invoice.js', placeholder: 'Window title', oninput: debounce(() => draw(), 150), label: 'Title' });
      const padding = select([['16', 'Padding 16'], ['32', 'Padding 32'], ['64', 'Padding 64'], ['96', 'Padding 96']], { value: '64', onchange: () => draw(), label: 'Padding' });
      const size = select([['13', '13px'], ['15', '15px'], ['18', '18px'], ['22', '22px']], { value: '15', onchange: () => draw(), label: 'Font size' });
      const scale = select([['1', '1×'], ['2', '2×'], ['3', '3×']], { value: '2', onchange: () => draw(), label: 'Export scale' });
      const nums = checkbox('Line numbers', { checked: true, onchange: () => draw() });
      const ctrl = checkbox('Window controls', { checked: true, onchange: () => draw() });
      const bg = checkbox('Background', { checked: true, onchange: () => draw() });
      function draw() { drawCode(canvas, { code: code.value || ' ', lang: lang.value, theme: theme.value, title: title.value, padding: Number(padding.value), fontSize: Number(size.value), lineNumbers: nums.input.checked, scale: Number(scale.value), windowControls: ctrl.input.checked, background: bg.input.checked }); }
      root.append(code, h('div.options', lang, theme, title, padding, size, scale, nums, ctrl, bg),
        options(button('Download PNG', async () => download(await canvasToBlob(canvas), 'code.png'), { kind: 'primary', iconName: 'download' }),
          button('Copy image', async () => { const blob = await canvasToBlob(canvas); try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Image copied', 'success'); } catch { toast('Clipboard unavailable; downloading instead'); download(blob, 'code.png'); } }, { kind: 'ghost', iconName: 'copy' })),
        h('div.canvas-wrap', canvas));
      draw();
    },
  },
  {
    id: 'favicon-generator', name: 'Favicon Generator', category: 'Images', tags: ['image', 'svg'], description: 'favicon.ico, PNG favicons, Apple touch and PWA icons from a logo or letter', keywords: 'favicon ico generator apple touch icon pwa manifest',
    render(root) {
      const snippet = output({ rows: 8, label: 'HTML <head> snippet', filename: 'favicon-snippet.html' });
      const name = input({ value: 'DevKit', label: 'App name' });
      const designer = iconDesigner(root, {});
      const go = async () => {
        const png = async (s) => bytesOf(await canvasToBlob(designer.render(s)));
        const icoFile = createIco([ico(16, await png(16)), ico(32, await png(32)), ico(48, await png(48))]);
        const files = [
          { name: 'favicon.ico', data: icoFile },
          { name: 'favicon-16x16.png', data: await png(16) },
          { name: 'favicon-32x32.png', data: await png(32) },
          { name: 'apple-touch-icon.png', data: await png(180) },
          { name: 'android-chrome-192x192.png', data: await png(192) },
          { name: 'android-chrome-512x512.png', data: await png(512) },
          { name: 'site.webmanifest', data: JSON.stringify({ name: name.value, short_name: name.value, icons: [{ src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' }, { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }], theme_color: '#ffffff', background_color: '#ffffff', display: 'standalone' }, null, 2) },
        ];
        download(new Blob([createZip(files)], { type: 'application/zip' }), 'favicons.zip');
      };
      snippet.set('<link rel="icon" href="/favicon.ico" sizes="48x48">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">\n<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">');
      root.append(field('App name (for the manifest)', name), options(button('Download favicon pack (.zip)', go, { kind: 'primary', iconName: 'download' }), button('favicon.ico only', async () => {
        const png = async (s) => bytesOf(await canvasToBlob(designer.render(s)));
        download(new Blob([createIco([ico(16, await png(16)), ico(32, await png(32)), ico(48, await png(48))])], { type: 'image/x-icon' }), 'favicon.ico');
      }, { kind: 'ghost' })), snippet);
    },
  },
  {
    id: 'app-icon-generator', name: 'App Icon Generator', category: 'Images', tags: ['image', 'svg'], description: 'Every iOS and Android launcher icon size from one image', keywords: 'app icon ios android launcher sizes generator',
    render(root) {
      const designer = iconDesigner(root, {});
      const IOS = [[20, [2, 3]], [29, [2, 3]], [40, [2, 3]], [60, [2, 3]], [76, [1, 2]], [83.5, [2]], [1024, [1]]];
      const ANDROID = [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]];
      const list = [];
      for (const [pt, scales] of IOS) for (const s of scales) list.push({ platform: 'iOS', name: `ios/AppIcon-${pt}@${s}x.png`, px: Math.round(pt * s) });
      for (const [d, px] of ANDROID) list.push({ platform: 'Android', name: `android/mipmap-${d}/ic_launcher.png`, px });
      list.push({ platform: 'Android', name: 'android/play-store-512.png', px: 512 });
      root.append(options(button('Download all icons (.zip)', async () => {
        const files = [];
        for (const it of list) files.push({ name: it.name, data: await bytesOf(await canvasToBlob(designer.render(it.px))) });
        files.push({ name: 'ios/Contents.json', data: JSON.stringify({ images: IOS.flatMap(([pt, scales]) => scales.map((s) => ({ size: `${pt}x${pt}`, idiom: pt === 1024 ? 'ios-marketing' : pt >= 76 && pt < 1024 ? 'ipad' : 'iphone', filename: `AppIcon-${pt}@${s}x.png`, scale: `${s}x` }))), info: { version: 1, author: 'devkit' } }, null, 2) });
        download(new Blob([createZip(files)], { type: 'application/zip' }), 'app-icons.zip');
      }, { kind: 'primary', iconName: 'download' })), notice('iOS adds its own rounded mask; set Radius to 0 for App Store icons and avoid transparency.'), dataTable([{ key: 'platform', label: 'Platform' }, { key: 'name', label: 'File' }, { key: 'px', label: 'Pixels' }], list));
    },
  },
  {
    id: 'sprite-sheet-generator', name: 'Sprite Sheet Generator', category: 'Images', tags: ['image'], description: 'Pack icons or frames into one PNG with CSS and JSON', keywords: 'sprite sheet css sprites pack atlas png',
    render(root) {
      const canvas = h('canvas.code-canvas');
      const css = output({ rows: 8, label: 'CSS', filename: 'sprites.css', mime: 'text/css' });
      const json = output({ rows: 6, label: 'JSON atlas', filename: 'sprites.json', mime: 'application/json' });
      let images = [];
      const pad = input({ type: 'number', value: '2', min: 0, label: 'Padding' });
      pad.classList.add('narrow');
      const layout = segmented([['grid', 'Grid'], ['row', 'Horizontal'], ['column', 'Vertical']], { value: 'grid', onchange: () => pack() });
      const prefix = input({ value: 'icon', label: 'Class prefix' });
      pad.addEventListener('input', debounce(() => pack(), 150));
      prefix.addEventListener('input', debounce(() => pack(), 150));
      function pack() {
        if (!images.length) return;
        const p = Number(pad.value) || 0;
        const cellW = Math.max(...images.map((i) => i.img.width));
        const cellH = Math.max(...images.map((i) => i.img.height));
        const n = images.length;
        const cols = layout.value === 'row' ? n : layout.value === 'column' ? 1 : Math.ceil(Math.sqrt(n));
        const rows = Math.ceil(n / cols);
        const frames = {};
        if (layout.value === 'grid') {
          canvas.width = cols * (cellW + p) - p; canvas.height = rows * (cellH + p) - p;
        } else if (layout.value === 'row') {
          canvas.width = images.reduce((a, i) => a + i.img.width + p, -p); canvas.height = cellH;
        } else { canvas.width = cellW; canvas.height = images.reduce((a, i) => a + i.img.height + p, -p); }
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let x = 0; let y = 0;
        images.forEach((it, idx) => {
          if (layout.value === 'grid') { x = (idx % cols) * (cellW + p); y = Math.floor(idx / cols) * (cellH + p); }
          ctx.drawImage(it.img, x, y);
          frames[it.name] = { x, y, w: it.img.width, h: it.img.height };
          if (layout.value === 'row') x += it.img.width + p;
          if (layout.value === 'column') y += it.img.height + p;
        });
        canvas.style.width = `${Math.min(canvas.width, 800)}px`;
        const pre = prefix.value || 'icon';
        css.set(`.${pre} {\n  display: inline-block;\n  background-image: url('sprites.png');\n  background-repeat: no-repeat;\n}\n${Object.entries(frames).map(([nm, f]) => `.${pre}-${nm} { width: ${f.w}px; height: ${f.h}px; background-position: -${f.x}px -${f.y}px; }`).join('\n')}`);
        json.set(JSON.stringify({ meta: { image: 'sprites.png', size: { w: canvas.width, h: canvas.height } }, frames }, null, 2));
      }
      root.append(fileDrop({ accept: 'image/*', multiple: true, label: 'Drop several icons or animation frames', onfiles: async (files) => {
        const loaded = await Promise.all(files.map(async (f) => ({ name: f.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), img: await loadImage(await readFileAsDataUrl(f)) })));
        images = [...images, ...loaded];
        pack();
      } }), h('div.options', layout, h('label.inline', h('span', 'Padding'), pad), h('label.inline', h('span', 'Prefix'), prefix), button('Clear', () => { images = []; canvas.width = 0; css.set(''); json.set(''); }, { kind: 'ghost' }),
        button('Download PNG', async () => images.length && download(await canvasToBlob(canvas), 'sprites.png'), { kind: 'primary', iconName: 'download' })),
      h('div.canvas-wrap.checker', canvas), css, json);
    },
  },
  {
    id: 'placeholder-image', name: 'Placeholder Image Generator', category: 'Images', tags: [], description: 'Dummy images of any size as PNG, JPG, WebP or SVG', keywords: 'placeholder dummy image generator size mock',
    render(root) {
      const canvas = h('canvas.code-canvas');
      const w = input({ type: 'number', value: '1200', min: 1, max: 8000, label: 'Width' });
      const hh = input({ type: 'number', value: '630', min: 1, max: 8000, label: 'Height' });
      w.classList.add('narrow'); hh.classList.add('narrow');
      const text = input({ placeholder: 'Text (default: W × H)', label: 'Text' });
      const bg = h('input', { type: 'color', value: '#e5e7eb', 'aria-label': 'Background' });
      const fg = h('input', { type: 'color', value: '#6b7280', 'aria-label': 'Text color' });
      const fmt = select([['image/png', 'PNG'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP'], ['svg', 'SVG']], { label: 'Format' });
      const svgOut = output({ rows: 3, label: 'SVG / data URI' });
      const presets = [[1200, 630, 'OG'], [1080, 1080, 'Square'], [1920, 1080, '1080p'], [800, 600, '4:3'], [300, 250, 'Ad'], [64, 64, 'Avatar']];
      for (const el of [w, hh, text]) el.addEventListener('input', debounce(() => draw(), 120));
      for (const el of [bg, fg]) el.addEventListener('input', () => draw());
      const svg = () => {
        const W = Number(w.value); const H = Number(hh.value); const t = text.value || `${W} × ${H}`;
        const fs = Math.max(10, Math.round(Math.min(W, H) / 8));
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${bg.value}"/><text x="50%" y="50%" fill="${fg.value}" font-family="system-ui,sans-serif" font-size="${fs}" font-weight="600" text-anchor="middle" dominant-baseline="middle">${t.replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' })[c])}</text></svg>`;
      };
      function draw() {
        const W = Math.min(8000, Number(w.value) || 1); const H = Math.min(8000, Number(hh.value) || 1);
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = bg.value; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = fg.value;
        ctx.font = `600 ${Math.max(10, Math.round(Math.min(W, H) / 8))}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text.value || `${W} × ${H}`, W / 2, H / 2);
        canvas.style.width = `${Math.min(W, 600)}px`;
        const s = svg();
        svgOut.set(`${s}\n\ndata:image/svg+xml,${encodeURIComponent(s)}`);
      }
      root.append(h('div.options', h('label.inline', h('span', 'W'), w), h('label.inline', h('span', 'H'), hh), text, h('label.inline', h('span', 'BG'), bg), h('label.inline', h('span', 'Text'), fg), fmt),
        h('div.chips', presets.map(([a, b, n]) => h('button.chip', { type: 'button', onclick: () => { w.value = a; hh.value = b; draw(); } }, `${n} ${a}×${b}`))),
        options(button('Download', async () => {
          if (fmt.value === 'svg') download(svg(), `placeholder-${w.value}x${hh.value}.svg`, 'image/svg+xml');
          else download(await canvasToBlob(canvas, fmt.value, 0.9), `placeholder-${w.value}x${hh.value}.${fmt.value.split('/')[1].replace('jpeg', 'jpg')}`);
        }, { kind: 'primary', iconName: 'download' })), h('div.canvas-wrap', canvas), svgOut);
      draw();
    },
  },
  {
    id: 'image-to-base64', name: 'Image to Base64', category: 'Images', tags: ['image'], description: 'Encode an image as a Base64 data URI for HTML or CSS', keywords: 'image base64 data uri embed css html',
    render(root) {
      const out = h('div');
      root.append(fileDrop({ accept: 'image/*', label: 'Drop an image (PNG, JPG, GIF, WebP, SVG, ICO)', onfiles: async ([f]) => {
        const dataUrl = await readFileAsDataUrl(f);
        const img = await loadImage(dataUrl).catch(() => null);
        const b64 = dataUrl.split(',')[1];
        const mk = (label, v, rows = 3) => { const o = output({ rows, label }); o.set(v); return o; };
        out.replaceChildren(h('img.preview', { src: dataUrl, alt: f.name }),
          kvTable([['File', f.name], ['Type', f.type || sniffMime(await readFileAsBytes(f))], ['Dimensions', img ? `${img.naturalWidth} × ${img.naturalHeight}` : ''], ['Original size', formatBytes(f.size)], ['Data URI size', `${formatBytes(dataUrl.length)} (+${(((dataUrl.length - f.size) / f.size) * 100).toFixed(0)}%)`]], { copyable: false }),
          f.size > 10240 ? notice('Images above ~10 KB are usually better served as files, because Base64 adds about 33% and cannot be cached separately.', 'warn') : null,
          mk('Data URI', dataUrl), mk('Base64 only', b64), mk('HTML', `<img src="${dataUrl}" alt="" width="${img?.naturalWidth ?? ''}" height="${img?.naturalHeight ?? ''}">`), mk('CSS', `background-image: url("${dataUrl}");`));
      } }), out);
    },
  },
  {
    id: 'og-image', name: 'Open Graph Image (1200×630)', category: 'Images', tags: ['image'], description: 'Link-preview images for websites and blogs', keywords: 'open graph og image social preview twitter card 1200x630',
    render(root) {
      const canvas = h('canvas.code-canvas');
      const title = textarea({ rows: 2, mono: false, value: 'Ship faster with 134 offline developer tools', label: 'Title' });
      const sub = input({ value: 'DevKit · Chrome extension', label: 'Subtitle' });
      const site = input({ value: 'devkit.example.com', label: 'Site' });
      const theme = select(Object.keys(THEMES), { label: 'Theme' });
      const align = segmented([['left', 'Left'], ['center', 'Center']], { value: 'left', onchange: () => draw() });
      let logo = null;
      for (const el of [title, sub, site]) el.addEventListener('input', debounce(() => draw(), 120));
      theme.addEventListener('change', () => draw());
      const meta = output({ rows: 5, label: 'Meta tags' });
      function wrapText(ctx, text, maxW) {
        const words = text.split(/\s+/); const lines = []; let cur = '';
        for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
        if (cur) lines.push(cur);
        return lines;
      }
      function draw() {
        const W = 1200; const H = 630; const th = THEMES[theme.value];
        canvas.width = W; canvas.height = H;
        canvas.style.width = '600px';
        const ctx = canvas.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, th.bg1); g.addColorStop(1, th.bg2);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc(W - 120 + Math.cos(i) * 40, 110 + Math.sin(i) * 40, 160 - i * 10, 0, Math.PI * 2); ctx.fill(); }
        const light = theme.value === 'Paper';
        const left = align.value === 'left';
        ctx.textAlign = left ? 'left' : 'center';
        const x = left ? 80 : W / 2;
        ctx.fillStyle = light ? '#111827' : '#ffffff';
        ctx.font = '800 68px system-ui, sans-serif';
        const lines = wrapText(ctx, title.value || 'Title', W - 160).slice(0, 4);
        const startY = H / 2 - (lines.length * 80) / 2 + 40;
        lines.forEach((l, i) => ctx.fillText(l, x, startY + i * 80));
        ctx.font = '500 32px system-ui, sans-serif';
        ctx.fillStyle = light ? '#4b5563' : 'rgba(255,255,255,0.8)';
        ctx.fillText(sub.value, x, startY + lines.length * 80 + 20);
        ctx.font = '600 26px system-ui, sans-serif';
        ctx.fillText(site.value, x, H - 60);
        if (logo) ctx.drawImage(logo, left ? 80 : W / 2 - 40, 60, 80, 80 * (logo.height / logo.width));
        meta.set(`<meta property="og:title" content="${(title.value || '').replace(/"/g, '&quot;')}">\n<meta property="og:description" content="${sub.value.replace(/"/g, '&quot;')}">\n<meta property="og:image" content="https://${site.value}/og.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">`);
      }
      root.append(field('Title', title), h('div.options', sub, site, theme, align), fileDrop({ accept: 'image/*', label: 'Optional: drop a logo', onfiles: async ([f]) => { logo = await loadImage(await readFileAsDataUrl(f)); draw(); } }),
        options(button('Download PNG', async () => download(await canvasToBlob(canvas), 'og-image.png'), { kind: 'primary', iconName: 'download' })), h('div.canvas-wrap', canvas), meta);
      draw();
    },
  },
  {
    id: 'hex-viewer', name: 'Hex Viewer', category: 'Files', tags: [], description: 'Raw bytes of any file in hex and ASCII, with search and an inspector', keywords: 'hex viewer editor dump binary file bytes inspector',
    render(root) {
      const PAGE = 64;
      let bytes = new TextEncoder().encode('DevKit hex viewer 🔍\nDrop any file to inspect its raw bytes.\n\u0000\u0001\u0002\u00ff');
      let page = 0;
      let selected = 0;
      let hits = [];
      const grid = h('div.hex-grid.mono', { tabindex: 0 });
      const inspector = h('div');
      const info = h('div.hint');
      const pageInfo = h('span.hint');
      const q = input({ placeholder: 'Search text or hex (e.g. 89 50 4E 47)', mono: true, label: 'Search' });
      const mode = select([['text', 'Text'], ['hex', 'Hex']], { label: 'Search mode' });
      const goto = input({ placeholder: 'Go to offset (0x1F or 31)', mono: true, label: 'Offset' });
      goto.classList.add('medium');
      const err = errorBox();
      function draw() {
        const rows = hexRows(bytes, page * PAGE * 16, PAGE);
        const hitSet = new Set();
        const plen = q.value ? (mode.value === 'hex' ? q.value.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '').length / 2 : new TextEncoder().encode(q.value).length) : 0;
        for (const s of hits) for (let i = 0; i < plen; i++) hitSet.add(s + i);
        grid.replaceChildren(...rows.map((r) => h('div.hex-row', h('span.off', r.offset.toString(16).padStart(8, '0')),
          h('span.bytes', r.hex.map((b, i) => { const off = r.offset + i; return h(`span.b${off === selected ? '.sel' : ''}${hitSet.has(off) ? '.hit' : ''}`, { onclick: () => { selected = off; draw(); } }, b); })),
          h('span.ascii', [...r.ascii].map((c, i) => { const off = r.offset + i; return h(`span${off === selected ? '.sel' : ''}${hitSet.has(off) ? '.hit' : ''}`, { onclick: () => { selected = off; draw(); } }, c); })))));
        const pages = Math.max(1, Math.ceil(bytes.length / (PAGE * 16)));
        pageInfo.textContent = `Page ${page + 1} / ${pages}`;
        inspector.replaceChildren(h('h3', `Offset ${selected} (0x${selected.toString(16).toUpperCase()})`), kvTable(Object.entries(inspectBytes(bytes, selected)), { copyable: false }));
      }
      const go = (off) => { selected = Math.max(0, Math.min(bytes.length - 1, off)); page = Math.floor(selected / (PAGE * 16)); draw(); };
      q.addEventListener('input', debounce(() => {
        try { hits = q.value ? findBytes(bytes, q.value, mode.value) : []; err.clear(); info.textContent = q.value ? `${hits.length}${hits.length >= 1000 ? '+' : ''} matches` : ''; if (hits.length) go(hits[0]); else draw(); } catch (e) { err.show(e.message); }
      }, 200));
      goto.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = goto.value.trim(); const n = /^0x/i.test(v) ? parseInt(v, 16) : Number(v); if (Number.isFinite(n)) go(n); } });
      grid.addEventListener('keydown', (e) => {
        const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 16, ArrowUp: -16, PageDown: PAGE * 16, PageUp: -PAGE * 16 }[e.key];
        if (d) { e.preventDefault(); go(selected + d); }
      });
      root.append(fileDrop({ label: 'Drop any file (it stays on this device)', onfiles: async ([f]) => { bytes = await readFileAsBytes(f); page = 0; selected = 0; hits = []; info.textContent = `${f.name} · ${formatBytes(f.size)} · ${sniffMime(bytes.subarray(0, 512))}`; draw(); } }),
        h('div.options', q, mode, goto, button('◀', () => { page = Math.max(0, page - 1); draw(); }, { kind: 'ghost', title: 'Previous page' }), pageInfo, button('▶', () => { page = Math.min(Math.ceil(bytes.length / (PAGE * 16)) - 1, page + 1); draw(); }, { kind: 'ghost', title: 'Next page' })),
        info, err, h('div.hex-layout', grid, inspector));
      draw();
    },
  },
];

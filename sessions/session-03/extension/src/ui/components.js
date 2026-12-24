// Reusable form controls and output widgets for tools.
import { h, icon, copyText, download, debounce, replace, clear } from './dom.js';

let uid = 0;
const nextId = (p) => `${p}-${++uid}`;

export function field(label, control, hint) {
  const id = control.id || nextId('f');
  control.id = id;
  return h('div.field', h('label', { for: id }, label), control, hint ? h('div.hint', hint) : null);
}

export function textarea({ value = '', placeholder = '', rows = 8, readonly = false, mono = true, oninput, spellcheck = false, label } = {}) {
  const ta = h('textarea', { rows, placeholder, readOnly: readonly, spellcheck: String(spellcheck), class: mono ? 'mono' : '', 'aria-label': label || placeholder || 'Text' });
  ta.value = value;
  if (oninput) ta.addEventListener('input', oninput);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !readonly && !e.ctrlKey && !e.metaKey && ta.dataset.tabs !== 'off') {
      e.preventDefault();
      const { selectionStart: s, selectionEnd: en } = ta;
      ta.setRangeText('  ', s, en, 'end');
      ta.dispatchEvent(new Event('input'));
    }
  });
  return ta;
}

export function input({ value = '', placeholder = '', type = 'text', oninput, mono = false, min, max, step, label } = {}) {
  const el = h('input', { type, placeholder, class: mono ? 'mono' : '', min, max, step, spellcheck: 'false', autocomplete: 'off', 'aria-label': label || placeholder || 'Input' });
  el.value = value;
  if (oninput) el.addEventListener('input', oninput);
  return el;
}

export function select(options, { value, onchange, label } = {}) {
  const el = h('select', { 'aria-label': label || 'Choose' }, options.map((o) => {
    const [v, text] = Array.isArray(o) ? o : [o, o];
    return h('option', { value: v }, text);
  }));
  if (value !== undefined) el.value = value;
  if (onchange) el.addEventListener('change', onchange);
  return el;
}

export function checkbox(label, { checked = false, onchange } = {}) {
  const cb = h('input', { type: 'checkbox', checked });
  if (onchange) cb.addEventListener('change', onchange);
  const wrap = h('label.check', cb, h('span', label));
  wrap.input = cb;
  return wrap;
}

export function segmented(options, { value, onchange, label = 'Mode' } = {}) {
  const wrap = h('div.segmented', { role: 'radiogroup', 'aria-label': label });
  let current = value ?? (Array.isArray(options[0]) ? options[0][0] : options[0]);
  const buttons = options.map((o) => {
    const [v, text] = Array.isArray(o) ? o : [o, o];
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === current), onclick: () => set(v, true) }, text);
    b.dataset.value = v;
    return b;
  });
  function set(v, fire) {
    current = v;
    for (const b of buttons) b.setAttribute('aria-checked', String(b.dataset.value === String(v)));
    if (fire && onchange) onchange(v);
  }
  wrap.append(...buttons);
  Object.defineProperty(wrap, 'value', { get: () => current, set: (v) => set(v, false) });
  return wrap;
}

export function button(text, onclick, { kind = '', iconName, title, type = 'button' } = {}) {
  return h(`button.btn${kind ? `.${kind}` : ''}`, { type, onclick, title }, iconName ? icon(iconName) : null, text ? h('span', text) : null);
}

export const row = (...children) => h('div.row', children);
export const options = (...children) => h('div.options', children);
export const section = (title, ...children) => h('section.block', title ? h('h3', title) : null, children);

export function errorBox() {
  const el = h('div.error', { role: 'alert', hidden: true });
  el.show = (msg, extra) => {
    el.hidden = !msg;
    replace(el, msg ?? '', extra ? h('div.error-extra', extra) : null);
  };
  el.clear = () => el.show(null);
  return el;
}

export function notice(text, kind = 'info') {
  return h(`div.notice.${kind}`, text);
}

/** Output area with copy and download actions. */
export function output({ rows = 8, filename = 'output.txt', mime = 'text/plain', label = 'Output', placeholder = 'Output appears here' } = {}) {
  const ta = textarea({ rows, readonly: true, placeholder, label });
  const meta = h('span.meta');
  const wrap = h('div.output',
    h('div.output-head', h('span.label', label), meta,
      h('div.actions',
        button('', () => copyText(ta.value), { iconName: 'copy', title: 'Copy output', kind: 'ghost' }),
        button('', () => download(ta.value, typeof filename === 'function' ? filename() : filename, mime), { iconName: 'download', title: 'Download output', kind: 'ghost' }))),
    ta);
  wrap.set = (v, metaText = '') => { ta.value = v ?? ''; meta.textContent = metaText; };
  wrap.get = () => ta.value;
  wrap.textarea = ta;
  return wrap;
}

/** Labelled input pane with paste, clear, file upload and optional swap. */
export function inputPane({ label = 'Input', value = '', placeholder = '', rows = 8, oninput, accept = '', allowFile = true } = {}) {
  const ta = textarea({ value, placeholder, rows, oninput, label });
  const fire = () => ta.dispatchEvent(new Event('input'));
  const file = h('input', { type: 'file', accept, hidden: true, onchange: async () => { const f = file.files[0]; if (f) { ta.value = await f.text(); fire(); } file.value = ''; } });
  const wrap = h('div.input-pane',
    h('div.output-head', h('span.label', label), h('span.meta'),
      h('div.actions',
        button('', async () => { try { ta.value = await navigator.clipboard.readText(); fire(); } catch { ta.focus(); } }, { iconName: 'paste', title: 'Paste from clipboard', kind: 'ghost' }),
        allowFile ? button('', () => file.click(), { iconName: 'upload', title: 'Load a file', kind: 'ghost' }) : null,
        button('', () => { ta.value = ''; fire(); ta.focus(); }, { iconName: 'clear', title: 'Clear', kind: 'ghost' }))),
    ta, file);
  wrap.textarea = ta;
  wrap.get = () => ta.value;
  wrap.set = (v) => { ta.value = v; fire(); };
  wrap.meta = wrap.querySelector('.meta');
  return wrap;
}

export function kvTable(entries, { copyable = true, mono = true } = {}) {
  return h('table.kv', h('tbody', entries.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => {
    const val = v instanceof Node ? v : String(v);
    return h('tr', h('th', k), h(`td${mono ? '.mono' : ''}`, val),
      copyable && !(v instanceof Node) ? h('td.copy-cell', button('', () => copyText(String(v)), { iconName: 'copy', title: `Copy ${k}`, kind: 'ghost' })) : h('td'));
  })));
}

export function dataTable(columns, rows, { mono = true, maxRows = 2000 } = {}) {
  const shown = rows.slice(0, maxRows);
  return h('div.table-wrap', h('table.data', h('thead', h('tr', columns.map((c) => h('th', c.label ?? c)))),
    h('tbody', shown.map((r) => h('tr', columns.map((c) => {
      const key = c.key ?? c;
      const v = typeof c.render === 'function' ? c.render(r) : r[key];
      return h(`td${mono ? '.mono' : ''}`, v instanceof Node ? v : v === undefined || v === null ? '' : String(v));
    }))))), rows.length > maxRows ? h('div.hint', `Showing ${maxRows} of ${rows.length} rows.`) : null);
}

/** True when a file matches an <input accept> list such as "image/*,.pdf". */
export function acceptMatches(file, accept) {
  if (!accept) return true;
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();
  return accept.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean).some((a) =>
    a.startsWith('.') ? name.endsWith(a) : a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : type === a);
}

/**
 * Images dragged out of a web page arrive as a URL, not a file.
 * Prefer the <img src> from the HTML flavour, then the URI list, then plain text.
 */
export function droppedUrl(dataTransfer) {
  const candidates = [];
  const html = dataTransfer.getData('text/html');
  if (html) {
    // DOMParser never runs scripts; we only read one attribute.
    const src = new DOMParser().parseFromString(html, 'text/html').querySelector('img[src]')?.getAttribute('src');
    if (src) candidates.push(src);
  }
  candidates.push(...dataTransfer.getData('text/uri-list').split(/\r?\n/).filter((l) => l && !l.startsWith('#')));
  candidates.push(dataTransfer.getData('text/plain').trim());
  return candidates.find((u) => /^(https?:\/\/|data:|blob:)/i.test(u)) ?? null;
}

function fileNameFor(url, type) {
  const ext = (type.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace('svg+xml', 'svg').replace(/[^a-z0-9]/gi, '');
  let base = 'web-image';
  try {
    if (/^https?:/i.test(url)) {
      const last = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
      if (/^[\w .()-]{1,80}$/.test(last)) base = last.replace(/\.[a-z0-9]{2,5}$/i, '');
    }
  } catch { /* keep default */ }
  return `${base}.${ext}`;
}

export function fileDrop({ accept = '', multiple = false, label = 'Drop a file here or click to choose', onfiles }) {
  const inputEl = h('input', { type: 'file', accept, multiple, hidden: true, onchange: () => { if (inputEl.files.length) onfiles([...inputEl.files]); inputEl.value = ''; } });
  const zone = h('div.dropzone', { tabindex: 0, role: 'button', onclick: () => inputEl.click(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputEl.click(); } } }, icon('upload', 20), h('span', label), inputEl);
  const note = h('div.drop-note', { role: 'status', hidden: true });
  const say = (msg, kind = '', ...extra) => { note.hidden = !msg; note.className = `drop-note${kind ? ` ${kind}` : ''}`; note.replaceChildren(msg ?? '', ...extra); };

  async function loadUrl(url) {
    let host = '';
    try { host = /^https?:/i.test(url) ? new URL(url).host : ''; } catch { /* data: or blob: */ }
    say(host ? `Loading image from ${host}…` : 'Loading dropped image…');
    let res;
    try {
      res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch {
      // Cross-origin reads need this site's permission. Requests must come from a click, so offer a button.
      const origin = host ? `${new URL(url).origin}/*` : '';
      const granted = origin && globalThis.chrome?.permissions ? await chrome.permissions.contains({ origins: [origin] }) : false;
      if (origin && globalThis.chrome?.permissions && !granted) {
        say(`${host} doesn't let other sites read its images. Allow DevKit to read images from this one site?`, 'warn',
          button(`Allow ${host}`, async () => {
            if (await chrome.permissions.request({ origins: [origin] })) loadUrl(url);
            else say('Permission was not granted. Save the image to your Mac, then drop the file here.', 'bad');
          }, { kind: 'primary' }));
      } else {
        say('DevKit could not download this image. Save it to your Mac, then drop the file here.', 'bad');
      }
      return;
    }
    if (!res.ok) { say(`The site refused the image (HTTP ${res.status}). Save it to your Mac, then drop the file here.`, 'bad'); return; }
    const blob = await res.blob();
    const file = new File([blob], fileNameFor(url, blob.type || 'application/octet-stream'), { type: blob.type });
    if (!acceptMatches(file, accept)) { say(`That link is ${blob.type || 'not a file this tool can open'}, not a supported file. Drag the image itself, not the page link.`, 'bad'); return; }
    say('');
    onfiles([file]);
  }

  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    if (e.dataTransfer.files.length) { say(''); onfiles([...e.dataTransfer.files]); return; }
    const url = droppedUrl(e.dataTransfer);
    if (url) loadUrl(url);
    else say('Nothing usable was dropped. Drop a file, or drag an image from a web page.', 'bad');
  });
  return h('div.dropzone-wrap', zone, note);
}

export function tabs(items, { onchange } = {}) {
  const bar = h('div.tabs', { role: 'tablist' });
  const body = h('div.tab-body');
  const buttons = items.map(([key, label], i) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === 0), onclick: () => select(key) }, label));
  bar.append(...buttons);
  function select(key) {
    buttons.forEach((b, i) => b.setAttribute('aria-selected', String(items[i][0] === key)));
    const item = items.find(([k]) => k === key);
    clear(body);
    body.append(item[2]());
    onchange?.(key);
  }
  const wrap = h('div', bar, body);
  queueMicrotask(() => select(items[0][0]));
  wrap.select = select;
  return wrap;
}

/** Chip list that copies on click. */
export function copyChips(values) {
  return h('div.chips', values.map((v) => h('button.chip.mono', { type: 'button', title: 'Copy', onclick: () => copyText(v) }, v)));
}

export { debounce };

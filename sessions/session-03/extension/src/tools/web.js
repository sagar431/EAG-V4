// URL, query string, HTTP client and request code generation tools.
import { h, debounce, copyText, formatBytes } from '../ui/dom.js';
import { inputPane, output, errorBox, options, input, button, checkbox, select, dataTable, notice, kvTable, field, textarea, segmented } from '../ui/components.js';
import { transformTool } from '../ui/transform.js';
import { jsonTree } from '../ui/jsontree.js';
import * as W from '../lib/web.js';
import * as H from '../lib/http.js';
import * as REF from '../lib/reference.js';

const SAMPLE_URL = 'https://shop.example.com:8443/products/shoes/running?color=blue&size=42&utm_source=newsletter&utm_medium=email&fbclid=IwAR0abc#reviews';
const SAMPLE_CURL = `curl -X POST 'https://httpbin.org/post?source=devkit' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer YOUR_TOKEN' \\
  -d '{"name":"DevKit","tools":134,"offline":true}'`;

/** Editable key/value list used by the query builder and request forms. */
function pairsEditor(initial = [], { onchange, keyPlaceholder = 'key', valuePlaceholder = 'value' } = {}) {
  const list = h('div.pairs');
  const add = (k = '', v = '') => {
    const kEl = input({ value: k, placeholder: keyPlaceholder, mono: true, oninput: () => onchange?.(), label: 'Key' });
    const vEl = input({ value: v, placeholder: valuePlaceholder, mono: true, oninput: () => onchange?.(), label: 'Value' });
    const rowEl = h('div.pair', kEl, vEl, button('', () => { rowEl.remove(); onchange?.(); }, { iconName: 'clear', kind: 'ghost', title: 'Remove' }));
    rowEl.get = () => ({ key: kEl.value, value: vEl.value });
    list.append(rowEl);
  };
  initial.forEach(([k, v]) => add(k, v));
  if (!initial.length) add();
  const wrap = h('div', list, button('Add', () => { add(); onchange?.(); }, { kind: 'ghost' }));
  wrap.get = () => [...list.children].map((r) => r.get()).filter((p) => p.key);
  wrap.set = (pairs) => { list.replaceChildren(); pairs.forEach((p) => add(p.key, p.value)); if (!pairs.length) add(); onchange?.(); };
  return wrap;
}

/** Request form shared by the generators. */
function requestForm(onchange, initial = {}) {
  const method = select(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'], { value: initial.method ?? 'GET', onchange, label: 'Method' });
  const url = input({ value: initial.url ?? 'https://api.example.com/v1/users?limit=10', mono: true, placeholder: 'https://…', oninput: debounce(onchange, 120), label: 'URL' });
  url.classList.add('wide');
  const headers = pairsEditor(initial.headers ?? [['Accept', 'application/json']], { onchange: debounce(onchange, 120), keyPlaceholder: 'Header', valuePlaceholder: 'Value' });
  const authType = select([['none', 'No auth'], ['bearer', 'Bearer token'], ['basic', 'Basic auth']], { value: 'none', onchange: () => { syncAuth(); onchange(); }, label: 'Auth' });
  const token = input({ placeholder: 'Token', mono: true, oninput: debounce(onchange, 120), label: 'Token' });
  const user = input({ placeholder: 'Username', oninput: debounce(onchange, 120), label: 'Username' });
  const pass = input({ placeholder: 'Password', type: 'password', oninput: debounce(onchange, 120), label: 'Password' });
  const authFields = h('div.row');
  const syncAuth = () => authFields.replaceChildren(...(authType.value === 'bearer' ? [token] : authType.value === 'basic' ? [user, pass] : []));
  const body = textarea({ rows: 5, value: initial.body ?? '', placeholder: 'Request body (JSON, form data, text)…', oninput: debounce(onchange, 150), label: 'Body' });
  const follow = checkbox('Follow redirects', { checked: true, onchange });
  const el = h('div.request-form', h('div.row', method, url), h('h4', 'Headers'), headers, h('h4', 'Authorization'), h('div.row', authType, authFields), h('h4', 'Body'), body, follow);
  el.get = () => {
    const req = H.emptyRequest();
    req.method = method.value;
    req.url = url.value.trim();
    req.headers = headers.get();
    req.body = ['GET', 'HEAD'].includes(method.value) ? '' : body.value;
    req.followRedirects = follow.input.checked;
    if (authType.value === 'bearer' && token.value) req.auth = { type: 'bearer', token: token.value };
    if (authType.value === 'basic' && user.value) req.auth = { type: 'basic', username: user.value, password: pass.value };
    if (req.body && !req.headers.some((x) => /^content-type$/i.test(x.key)) && /^\s*[{[]/.test(req.body)) req.headers.push({ key: 'Content-Type', value: 'application/json' });
    return req;
  };
  el.set = (req) => {
    method.value = req.method; url.value = req.url; headers.set(req.headers); body.value = req.body ?? '';
    follow.input.checked = !!req.followRedirects;
    if (req.auth?.type === 'basic') { authType.value = 'basic'; user.value = req.auth.username; pass.value = req.auth.password; } else authType.value = 'none';
    syncAuth(); onchange();
  };
  return el;
}

function generatorTool(id, name, description, lang, keywords) {
  return {
    id, name, category: 'HTTP', tags: [], description, keywords,
    render(root, ctx) {
      const out = output({ rows: 14, label: name.replace(/ Generator| Command Generator/, ''), filename: { fetch: 'request.js', Axios: 'request.js', HTTPie: 'request.sh', cURL: 'request.sh' }[lang] ?? 'request.txt' });
      const err = errorBox();
      const form = requestForm(run, { method: 'POST', body: '{\n  "name": "Ana",\n  "role": "admin"\n}', headers: [['Accept', 'application/json']] });
      const style = lang === 'fetch' ? segmented([['await', 'async/await'], ['then', '.then()']], { value: 'await', onchange: run }) : null;
      function run() {
        try {
          const req = form.get();
          if (!req.url) throw new Error('Enter a URL.');
          new URL(req.url);
          out.set(lang === 'fetch' ? H.toFetch(req, { asyncAwait: style.value === 'await' }) : H.GENERATORS[lang](req));
          err.clear();
        } catch (e) { err.show(e.message); out.set(''); }
      }
      const importBox = h('details', h('summary', 'Import from cURL'), (() => {
        const ta = textarea({ rows: 4, placeholder: 'Paste a cURL command…', label: 'cURL' });
        return h('div', ta, button('Import', () => { try { form.set(H.parseCurl(ta.value)); } catch (e) { err.show(e.message); } }, { kind: 'ghost' }));
      })());
      root.append(importBox, form, style ? options(style) : null, err, out);
      run();
    },
  };
}

export default [
  {
    id: 'url-parser', name: 'URL Parser', category: 'Web', tags: ['text'],
    description: 'Break a URL into protocol, host, path, query and fragment', keywords: 'url parse parts host path query hash',
    render(root, ctx) {
      const err = errorBox();
      const out = h('div');
      const url = input({ value: ctx.input ?? SAMPLE_URL, mono: true, oninput: debounce(run, 120), placeholder: 'https://…', label: 'URL' });
      url.classList.add('wide');
      function run() {
        if (!url.value.trim()) { out.replaceChildren(); err.clear(); return; }
        try {
          const p = W.parseUrl(url.value);
          err.clear();
          out.replaceChildren(
            kvTable([['Protocol', p.protocol], ['Username', p.username], ['Password', p.password], ['Hostname', p.hostname], ['Port', p.port], ['Origin', p.origin], ['Path', p.pathname], ['Query', p.search], ['Fragment', p.hash], ['TLD', p.tld], ['IP address host', p.isIp ? 'Yes' : '']]),
            p.pathSegments.length ? h('div', h('h3', 'Path segments'), dataTable(['#', 'Segment'], p.pathSegments.map((s, i) => ({ '#': i + 1, Segment: s })))) : null,
            p.params.length ? h('div', h('h3', `Query parameters (${p.params.length})`), dataTable([{ key: 'key', label: 'Key' }, { key: 'value', label: 'Value (decoded)' }], p.params)) : null,
            options(button('Open in URL Cleaner', () => ctx.open('url-cleaner', { input: url.value }), { kind: 'ghost' })),
          );
        } catch (e) { err.show(e.message); out.replaceChildren(); }
      }
      root.append(url, err, out);
      run();
    },
  },
  {
    id: 'url-cleaner', name: 'URL Cleaner', category: 'Web', tags: [], popular: true,
    description: 'Strip utm_, fbclid, gclid and other tracking from links', keywords: 'url clean tracking utm fbclid gclid privacy amazon link',
    render: transformTool({
      sample: `${SAMPLE_URL}\nhttps://www.amazon.in/Some-Product-Name/dp/B0ABCDEFGH/ref=sr_1_3?crid=2X&keywords=shoes&qid=1712345&sr=8-3\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ&si=AbCdEf123`,
      placeholder: 'One or more URLs, one per line…',
      options: [
        { id: 'hash', label: 'Remove #fragment', type: 'checkbox' },
        { id: 'extra', label: 'Also remove (comma, * wildcard)', type: 'text', default: '' },
      ],
      run: (s, o) => {
        let removed = 0;
        const lines = s.split('\n').map((line) => {
          if (!line.trim()) return line;
          try {
            const r = W.cleanUrl(line, { stripHash: o.hash, extra: (o.extra ?? '').split(',').map((x) => x.trim()) });
            removed += r.removed.length;
            return r.url;
          } catch { return `# Not a URL: ${line}`; }
        });
        return { output: lines.join('\n'), meta: `${removed} tracking parameter${removed === 1 ? '' : 's'} removed` };
      },
    }),
  },
  {
    id: 'utm-cleaner', name: 'UTM Cleaner', category: 'Web', tags: [],
    description: 'Remove UTM campaign parameters from a link', keywords: 'utm remove campaign source medium',
    render: transformTool({
      sample: 'https://example.com/blog/post?id=42&utm_source=twitter&utm_medium=social&utm_campaign=launch&ref=home',
      placeholder: 'One URL per line…',
      run: (s) => s.split('\n').map((l) => { if (!l.trim()) return l; try { return W.cleanUrl(l, { utmOnly: true }).url; } catch { return `# Not a URL: ${l}`; } }).join('\n'),
    }),
  },
  {
    id: 'query-string-builder', name: 'Query String Builder', category: 'Web', tags: [],
    description: 'Build properly encoded ?key=value strings', keywords: 'query string build url params encode',
    render(root) {
      const out = output({ rows: 3, label: 'Result' });
      const base = input({ value: 'https://api.example.com/search', mono: true, placeholder: 'Base URL (optional)', oninput: debounce(run, 100), label: 'Base URL' });
      base.classList.add('wide');
      const plus = checkbox('Encode spaces as +', { onchange: run });
      const skip = checkbox('Skip empty values', { onchange: run });
      const pairs = pairsEditor([['q', 'running shoes & socks'], ['page', '2'], ['sort', 'price:asc'], ['tag', 'été']], { onchange: debounce(run, 100) });
      function run() { out.set(W.buildQuery(pairs.get(), { base: base.value.trim(), encodeSpacesAsPlus: plus.input.checked, skipEmpty: skip.input.checked })); }
      root.append(field('Base URL', base), h('h4', 'Parameters'), pairs, options(plus, skip), out);
      run();
    },
  },
  {
    id: 'query-string-parser', name: 'Query String Parser', category: 'Web', tags: [],
    description: 'See every parameter in a URL, decoded', keywords: 'query string parse params decode',
    render(root, ctx) {
      const out = h('div');
      const jsonOut = output({ rows: 6, label: 'As JSON', filename: 'params.json' });
      const pane = inputPane({ label: 'URL or query string', value: ctx.input ?? SAMPLE_URL, rows: 3, oninput: debounce(run, 120), allowFile: false });
      function run() {
        const params = W.parseQuery(pane.get());
        const obj = {};
        for (const p of params) obj[p.key] = obj[p.key] === undefined ? p.value : [].concat(obj[p.key], p.value);
        jsonOut.set(params.length ? JSON.stringify(obj, null, 2) : '');
        out.replaceChildren(params.length ? dataTable([{ key: 'key', label: 'Key' }, { key: 'value', label: 'Decoded value' }, { key: 'rawValue', label: 'Raw' }], params) : notice('No query parameters found.'));
      }
      root.append(pane, out, jsonOut);
      run();
    },
  },
  {
    id: 'utm-link-builder', name: 'UTM Link Builder', category: 'Web', tags: [],
    description: 'Campaign URLs with utm_source, medium and campaign', keywords: 'utm campaign link builder google analytics',
    render(root) {
      const out = output({ rows: 3, label: 'Campaign URL' });
      const err = errorBox();
      const f = {};
      const mk = (id, label, value, hint) => { f[id] = input({ value, placeholder: label, oninput: debounce(run, 100), label }); return field(label, f[id], hint); };
      const lower = checkbox('Lowercase values', { checked: true, onchange: run });
      function run() {
        try {
          out.set(W.buildUtm(f.url.value, { source: f.source.value, medium: f.medium.value, campaign: f.campaign.value, term: f.term.value, content: f.content.value, id: f.id.value, lowercase: lower.input.checked }));
          err.clear();
        } catch (e) { out.set(''); err.show(e.message); }
      }
      root.append(h('div.form-grid',
        mk('url', 'Website URL *', 'https://devkit.example.com/pricing'),
        mk('source', 'Campaign source *', 'newsletter', 'Referrer, e.g. google, newsletter'),
        mk('medium', 'Campaign medium', 'email', 'Marketing medium, e.g. cpc, email, social'),
        mk('campaign', 'Campaign name', 'Spring Launch', 'Product, promo code or slogan'),
        mk('term', 'Campaign term', '', 'Paid search keywords'),
        mk('content', 'Campaign content', '', 'Differentiate ads or links'),
        mk('id', 'Campaign ID', '', 'Ads campaign identifier')), lower, err, out);
      run();
    },
  },
  {
    id: 'http-client', name: 'HTTP Client', category: 'HTTP', tags: [],
    description: 'Send GET, POST, PUT, PATCH and DELETE requests from your browser', keywords: 'http client rest api request postman send',
    render(root) {
      const err = errorBox();
      const result = h('div');
      const form = requestForm(() => {}, { method: 'GET', url: 'https://httpbin.org/get?hello=devkit' });
      const sendBtn = button('Send', send, { kind: 'primary', iconName: 'play' });
      let controller;
      async function send() {
        let req;
        try {
          req = form.get();
          const url = new URL(req.url);
          if (!/^https?:$/.test(url.protocol)) throw new Error('Only http and https URLs are supported.');
          const origin = `${url.protocol}//${url.hostname}/*`;
          if (globalThis.chrome?.permissions) {
            // request() must run inside the click gesture; it resolves true at once when already granted.
            const granted = await chrome.permissions.request({ origins: [origin] });
            if (!granted) throw new Error(`DevKit needs your permission to contact ${url.hostname}. The request was not sent.`);
          }
        } catch (e) { err.show(e.message); return; }
        err.clear();
        controller?.abort();
        controller = new AbortController();
        const headers = new Headers();
        for (const x of req.headers) { try { headers.append(x.key, x.value); } catch { /* skip invalid */ } }
        if (req.auth?.type === 'bearer') headers.set('Authorization', `Bearer ${req.auth.token}`);
        if (req.auth?.type === 'basic') headers.set('Authorization', `Basic ${btoa(`${req.auth.username}:${req.auth.password}`)}`);
        result.replaceChildren(notice('Sending…'));
        const t0 = performance.now();
        try {
          const res = await fetch(req.url, { method: req.method, headers, body: req.body || undefined, redirect: req.followRedirects ? 'follow' : 'manual', signal: controller.signal, credentials: 'omit', cache: 'no-store' });
          const buf = await res.arrayBuffer();
          const ms = Math.round(performance.now() - t0);
          const text = new TextDecoder().decode(buf);
          const ct = res.headers.get('content-type') ?? '';
          let bodyView;
          let pretty = text;
          if (/json/i.test(ct) || /^\s*[{[]/.test(text)) {
            try { const v = JSON.parse(text); pretty = JSON.stringify(v, null, 2); bodyView = jsonTree(v); } catch { /* text */ }
          }
          const raw = output({ rows: 14, label: 'Body', filename: 'response.txt' });
          raw.set(pretty);
          const status = REF.HTTP_STATUS.find((s) => s.code === res.status);
          result.replaceChildren(
            h(`div.status.${res.ok ? 'ok' : res.status >= 400 ? 'bad' : 'warn'}`, `${res.status} ${res.statusText || status?.name || ''} · ${ms} ms · ${formatBytes(buf.byteLength)}${res.redirected ? ' · redirected' : ''}`),
            bodyView ? h('details', { open: true }, h('summary', 'Tree'), bodyView) : null,
            raw,
            h('details', h('summary', `Response headers (${[...res.headers].length})`), dataTable(['Header', 'Value'], [...res.headers].map(([k, v]) => ({ Header: k, Value: v })))),
          );
        } catch (e) {
          result.replaceChildren();
          err.show(e.name === 'AbortError' ? 'Request cancelled.' : `Request failed: ${e.message}`, 'Check the URL, your network connection, and whether the server accepts this request.');
        }
      }
      root.append(notice('Requests are sent directly from your browser. DevKit asks for permission for each new host the first time. Cookies are not sent.'), form, options(sendBtn, button('Cancel', () => controller?.abort(), { kind: 'ghost' }), button('Copy as cURL', () => copyText(H.toCurl(form.get())), { kind: 'ghost', iconName: 'copy' })), err, result);
    },
  },
  {
    id: 'curl-converter', name: 'cURL Converter', category: 'HTTP', tags: [],
    description: 'Turn a cURL command into fetch, Axios, Python, Go or PHP', keywords: 'curl convert fetch axios python requests go php httpie',
    render(root, ctx) {
      const err = errorBox();
      const target = segmented(Object.keys(H.GENERATORS).filter((k) => k !== 'cURL'), { value: 'fetch', onchange: run, label: 'Language' });
      const out = output({ rows: 14, label: 'Code' });
      const summary = h('div');
      const pane = inputPane({ label: 'cURL command', value: ctx.input ?? SAMPLE_CURL, rows: 6, oninput: debounce(run, 150), allowFile: false });
      function run() {
        if (!pane.get().trim()) { out.set(''); summary.replaceChildren(); err.clear(); return; }
        try {
          const req = H.parseCurl(pane.get());
          out.set(H.GENERATORS[target.value](req));
          summary.replaceChildren(kvTable([['Method', req.method], ['URL', req.url], ['Headers', req.headers.length], ['Body', req.body ? `${req.body.length} chars` : '—'], ['Auth', req.auth ? req.auth.type : '—']], { copyable: false }));
          err.clear();
        } catch (e) { err.show(e.message); out.set(''); summary.replaceChildren(); }
      }
      root.append(pane, options(target), err, out, summary);
      run();
    },
  },
  generatorTool('curl-generator', 'cURL Generator', 'Build a cURL command from a request form', 'cURL', 'curl command builder generate'),
  generatorTool('fetch-generator', 'fetch() Code Generator', 'JavaScript fetch code for any request', 'fetch', 'fetch javascript code generate'),
  generatorTool('axios-generator', 'Axios Code Generator', 'Axios request code for any request', 'Axios', 'axios code generate javascript'),
  generatorTool('httpie-generator', 'HTTPie Command Generator', 'HTTPie commands for any request', 'HTTPie', 'httpie http command generate'),
  {
    id: 'http-headers', name: 'HTTP Headers Reference', category: 'Reference', tags: [],
    description: 'What every common request and response header does', keywords: 'http headers reference cors cache security',
    render(root) {
      const q = input({ placeholder: 'Search headers…', oninput: () => draw() });
      const dir = select([['all', 'All'], ['Request', 'Request'], ['Response', 'Response'], ['Both', 'Both']], { onchange: () => draw(), label: 'Direction' });
      const list = h('div');
      function draw() {
        const t = q.value.toLowerCase();
        const rows = REF.HTTP_HEADERS.filter((x) => (dir.value === 'all' || x.direction === dir.value) && (!t || `${x.name} ${x.description}`.toLowerCase().includes(t)));
        list.replaceChildren(dataTable([{ key: 'name', label: 'Header' }, { key: 'direction', label: 'Type' }, { key: 'description', label: 'Purpose' }, { key: 'example', label: 'Example' }], rows, { mono: false }));
      }
      root.append(options(q, dir), list);
      draw();
    },
  },
  {
    id: 'http-status-codes', name: 'HTTP Status Codes', category: 'Reference', tags: [],
    description: 'Every status code with meaning and usage', keywords: 'http status codes 404 500 301 reference',
    render(root, ctx) {
      const q = input({ value: ctx.input ?? '', placeholder: 'Search by code or name, e.g. 4 or redirect…', oninput: () => draw() });
      const list = h('div.status-list');
      function draw() {
        const t = q.value.trim().toLowerCase();
        const groups = {};
        for (const s of REF.HTTP_STATUS.filter((x) => !t || String(x.code).startsWith(t) || `${x.name} ${x.meaning} ${x.usage}`.toLowerCase().includes(t))) (groups[s.class] ??= []).push(s);
        list.replaceChildren(...Object.entries(groups).map(([cls, items]) => h('div', h('h3', cls), ...items.map((s) => h(`div.status-card.c${String(s.code)[0]}`, h('div.code', String(s.code)), h('div', h('strong', s.name), h('div', s.meaning), h('div.hint', s.usage)))))));
      }
      root.append(q, list);
      draw();
    },
  },
  {
    id: 'mime-lookup', name: 'MIME Type Lookup', category: 'Reference', tags: [],
    description: 'Find the MIME type for an extension, or the reverse', keywords: 'mime type content-type extension lookup',
    render(root, ctx) {
      const q = input({ value: ctx.input ?? 'webp', placeholder: '.png, pdf or image/svg+xml', oninput: () => draw(), mono: true });
      const list = h('div');
      function draw() {
        const rows = q.value.trim() ? REF.lookupMime(q.value) : Object.entries(REF.MIME_TYPES).map(([ext, mime]) => ({ ext, mime }));
        list.replaceChildren(rows.length ? dataTable([{ key: 'ext', label: 'Extension', render: (r) => `.${r.ext}` }, { key: 'mime', label: 'MIME type' }, { key: 'copy', label: '', render: (r) => button('', () => copyText(r.mime), { iconName: 'copy', kind: 'ghost', title: 'Copy' }) }], rows) : notice('No match. Unknown binary files usually use application/octet-stream.'));
      }
      root.append(q, list);
      draw();
    },
  },
];

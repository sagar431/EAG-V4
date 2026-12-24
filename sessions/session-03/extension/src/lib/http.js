// HTTP request model, cURL parsing, and code generation for several clients.

export function emptyRequest() {
  return { method: 'GET', url: '', headers: [], body: '', auth: null, insecure: false, followRedirects: false, compressed: false, formFields: [] };
}

/** Split a shell command into words, honouring quotes, escapes and line continuations. */
export function shellSplit(cmd) {
  const s = cmd.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ');
  const out = [];
  let cur = '';
  let i = 0;
  let has = false;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { if (has) { out.push(cur); cur = ''; has = false; } i++; continue; }
    has = true;
    if (c === "'") {
      const j = s.indexOf("'", i + 1);
      if (j < 0) throw new Error('Unclosed single quote.');
      cur += s.slice(i + 1, j); i = j + 1;
    } else if (c === '$' && s[i + 1] === "'") {
      let j = i + 2;
      while (j < s.length && s[j] !== "'") {
        if (s[j] === '\\') {
          const n = s[j + 1];
          cur += { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"' }[n] ?? n; j += 2;
        } else cur += s[j++];
      }
      i = j + 1;
    } else if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') {
        if (s[j] === '\\' && ['"', '\\', '$', '`', '\n'].includes(s[j + 1])) { cur += s[j + 1]; j += 2; } else cur += s[j++];
      }
      if (j >= s.length) throw new Error('Unclosed double quote.');
      i = j + 1;
    } else if (c === '\\') { cur += s[i + 1] ?? ''; i += 2; } else { cur += c; i++; }
  }
  if (has) out.push(cur);
  return out;
}

export function parseCurl(cmd) {
  const args = shellSplit(cmd.trim());
  if (!args.length || !/^curl(\.exe)?$/i.test(args[0])) throw new Error('The command must start with "curl".');
  const req = emptyRequest();
  const data = [];
  let explicitMethod = null;
  let getMode = false;
  const takes = new Set(['-X', '--request', '-H', '--header', '-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '--json', '-u', '--user', '-F', '--form', '--url', '-A', '--user-agent', '-e', '--referer', '-b', '--cookie', '-o', '--output', '-m', '--max-time', '--connect-timeout', '-x', '--proxy', '-T', '--upload-file']);
  for (let i = 1; i < args.length; i++) {
    let a = args[i];
    let val;
    const eq = a.match(/^(--[a-z-]+)=(.*)$/s);
    if (eq && takes.has(eq[1])) { a = eq[1]; val = eq[2]; }
    else if (/^-[XHdduFAebmxT]./.test(a) && !a.startsWith('--')) { val = a.slice(2); a = a.slice(0, 2); }
    const next = () => (val !== undefined ? val : args[++i] ?? '');
    switch (a) {
      case '-X': case '--request': explicitMethod = next().toUpperCase(); break;
      case '-H': case '--header': {
        const h = next();
        const idx = h.indexOf(':');
        if (idx > 0) req.headers.push({ key: h.slice(0, idx).trim(), value: h.slice(idx + 1).trim() });
        break;
      }
      case '-d': case '--data': case '--data-ascii': case '--data-raw': case '--data-binary': data.push(next()); break;
      case '--data-urlencode': {
        const v = next();
        const k = v.indexOf('=');
        data.push(k >= 0 ? `${v.slice(0, k)}=${encodeURIComponent(v.slice(k + 1))}` : encodeURIComponent(v));
        break;
      }
      case '--json':
        data.push(next());
        if (!req.headers.some((h) => /^content-type$/i.test(h.key))) req.headers.push({ key: 'Content-Type', value: 'application/json' });
        if (!req.headers.some((h) => /^accept$/i.test(h.key))) req.headers.push({ key: 'Accept', value: 'application/json' });
        break;
      case '-F': case '--form': {
        const v = next();
        const k = v.indexOf('=');
        req.formFields.push({ key: v.slice(0, k), value: v.slice(k + 1) });
        break;
      }
      case '-u': case '--user': {
        const v = next();
        const k = v.indexOf(':');
        req.auth = { type: 'basic', username: k >= 0 ? v.slice(0, k) : v, password: k >= 0 ? v.slice(k + 1) : '' };
        break;
      }
      case '-A': case '--user-agent': req.headers.push({ key: 'User-Agent', value: next() }); break;
      case '-e': case '--referer': req.headers.push({ key: 'Referer', value: next() }); break;
      case '-b': case '--cookie': req.headers.push({ key: 'Cookie', value: next() }); break;
      case '--url': req.url = next(); break;
      case '-G': case '--get': getMode = true; break;
      case '-I': case '--head': explicitMethod = 'HEAD'; break;
      case '-k': case '--insecure': req.insecure = true; break;
      case '-L': case '--location': req.followRedirects = true; break;
      case '--compressed': req.compressed = true; break;
      default:
        if (takes.has(a)) next();
        else if (!a.startsWith('-') && !req.url) req.url = a;
    }
  }
  if (!req.url) throw new Error('No URL found in the cURL command.');
  if (!/^[a-z]+:\/\//i.test(req.url)) req.url = `http://${req.url}`;
  const body = data.join('&');
  if (getMode && body) {
    req.url += (req.url.includes('?') ? '&' : '?') + body;
  } else req.body = body;
  req.method = explicitMethod ?? (req.body || req.formFields.length ? 'POST' : 'GET');
  if (req.body && !req.headers.some((h) => /^content-type$/i.test(h.key)) && !req.formFields.length) {
    req.headers.push({ key: 'Content-Type', value: 'application/x-www-form-urlencoded' });
  }
  return req;
}

const sq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const js = (s) => JSON.stringify(String(s));
const py = (s) => JSON.stringify(String(s));
const php = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const goStr = (s) => (String(s).includes('`') ? JSON.stringify(String(s)) : `\`${s}\``);

function headerList(req) {
  const h = req.headers.filter((x) => x.key);
  if (req.auth?.type === 'bearer') h.push({ key: 'Authorization', value: `Bearer ${req.auth.token}` });
  if (req.auth?.type === 'basic') h.push({ key: 'Authorization', value: `Basic ${btoa(`${req.auth.username}:${req.auth.password}`)}` });
  return h;
}

function jsonBody(req) {
  const ct = req.headers.find((h) => /^content-type$/i.test(h.key))?.value ?? '';
  if (!req.body) return undefined;
  if (/json/i.test(ct) || (!ct && /^\s*[{[]/.test(req.body))) {
    try { return JSON.parse(req.body); } catch { return undefined; }
  }
  return undefined;
}

export function toCurl(req, { multiline = true } = {}) {
  const parts = ['curl'];
  if (req.method !== 'GET' || (!req.body && req.method === 'GET' && false)) parts.push(`-X ${req.method}`);
  parts.push(sq(req.url));
  for (const h of req.headers.filter((x) => x.key)) parts.push(`-H ${sq(`${h.key}: ${h.value}`)}`);
  if (req.auth?.type === 'basic') parts.push(`-u ${sq(`${req.auth.username}:${req.auth.password}`)}`);
  if (req.auth?.type === 'bearer') parts.push(`-H ${sq(`Authorization: Bearer ${req.auth.token}`)}`);
  for (const f of req.formFields ?? []) parts.push(`-F ${sq(`${f.key}=${f.value}`)}`);
  if (req.body) parts.push(`--data-raw ${sq(req.body)}`);
  if (req.followRedirects) parts.push('-L');
  if (req.compressed) parts.push('--compressed');
  if (req.insecure) parts.push('-k');
  return parts.join(multiline ? ' \\\n  ' : ' ');
}

export function toFetch(req, { asyncAwait = true } = {}) {
  const headers = headerList(req);
  const opts = [`  method: ${js(req.method)},`];
  if (headers.length) opts.push(`  headers: {\n${headers.map((h) => `    ${js(h.key)}: ${js(h.value)},`).join('\n')}\n  },`);
  const jb = jsonBody(req);
  let pre = '';
  if (req.formFields?.length) {
    pre = `const form = new FormData();\n${req.formFields.map((f) => `form.append(${js(f.key)}, ${js(f.value.replace(/^@/, ''))});${f.value.startsWith('@') ? ' // replace with a File/Blob' : ''}`).join('\n')}\n\n`;
    opts.push('  body: form,');
  } else if (jb !== undefined) opts.push(`  body: JSON.stringify(${JSON.stringify(jb, null, 2).replace(/\n/g, '\n  ')}),`);
  else if (req.body) opts.push(`  body: ${js(req.body)},`);
  if (req.followRedirects === false && false) opts.push("  redirect: 'manual',");
  const call = `fetch(${js(req.url)}, {\n${opts.join('\n')}\n})`;
  if (asyncAwait) {
    return `${pre}const response = await ${call};\n\nif (!response.ok) {\n  throw new Error(\`HTTP \${response.status}\`);\n}\n\nconst data = await response.${jb !== undefined || /json/i.test(headers.find((h) => /^accept$/i.test(h.key))?.value ?? '') ? 'json' : 'text'}();\nconsole.log(data);`;
  }
  return `${pre}${call}\n  .then((response) => {\n    if (!response.ok) throw new Error(\`HTTP \${response.status}\`);\n    return response.text();\n  })\n  .then(console.log)\n  .catch(console.error);`;
}

export function toAxios(req) {
  const headers = headerList(req).filter((h) => !(req.auth?.type === 'basic' && /^authorization$/i.test(h.key)));
  const cfg = [`  method: ${js(req.method.toLowerCase())},`, `  url: ${js(req.url)},`];
  if (headers.length) cfg.push(`  headers: {\n${headers.map((h) => `    ${js(h.key)}: ${js(h.value)},`).join('\n')}\n  },`);
  if (req.auth?.type === 'basic') cfg.push(`  auth: { username: ${js(req.auth.username)}, password: ${js(req.auth.password)} },`);
  const jb = jsonBody(req);
  let pre = "import axios from 'axios';\n\n";
  if (req.formFields?.length) {
    pre += `const form = new FormData();\n${req.formFields.map((f) => `form.append(${js(f.key)}, ${js(f.value.replace(/^@/, ''))});`).join('\n')}\n\n`;
    cfg.push('  data: form,');
  } else if (jb !== undefined) cfg.push(`  data: ${JSON.stringify(jb, null, 2).replace(/\n/g, '\n  ')},`);
  else if (req.body) cfg.push(`  data: ${js(req.body)},`);
  if (req.followRedirects === false) cfg.push('  maxRedirects: 0,');
  return `${pre}try {\n  const response = await axios({\n  ${cfg.join('\n  ')}\n  });\n  console.log(response.data);\n} catch (error) {\n  console.error(error.response?.status, error.message);\n}`;
}

export function toPython(req) {
  const headers = headerList(req).filter((h) => !(req.auth?.type === 'basic' && /^authorization$/i.test(h.key)));
  const lines = ['import requests', ''];
  lines.push(`url = ${py(req.url)}`);
  const args = ['url'];
  if (headers.length) {
    lines.push(`headers = {\n${headers.map((h) => `    ${py(h.key)}: ${py(h.value)},`).join('\n')}\n}`);
    args.push('headers=headers');
  }
  const jb = jsonBody(req);
  if (req.formFields?.length) {
    const files = req.formFields.filter((f) => f.value.startsWith('@'));
    const fields = req.formFields.filter((f) => !f.value.startsWith('@'));
    if (fields.length) { lines.push(`data = {\n${fields.map((f) => `    ${py(f.key)}: ${py(f.value)},`).join('\n')}\n}`); args.push('data=data'); }
    if (files.length) { lines.push(`files = {\n${files.map((f) => `    ${py(f.key)}: open(${py(f.value.slice(1))}, "rb"),`).join('\n')}\n}`); args.push('files=files'); }
  } else if (jb !== undefined) {
    lines.push(`payload = ${JSON.stringify(jb, null, 4).replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None')}`);
    args.push('json=payload');
  } else if (req.body) { lines.push(`data = ${py(req.body)}`); args.push('data=data'); }
  if (req.auth?.type === 'basic') args.push(`auth=(${py(req.auth.username)}, ${py(req.auth.password)})`);
  if (req.insecure) args.push('verify=False');
  if (!req.followRedirects && req.method !== 'GET') args.push('allow_redirects=False');
  args.push('timeout=30');
  lines.push('', `response = requests.request(${py(req.method)}, ${args.join(', ')})`, 'response.raise_for_status()', 'print(response.text)');
  return lines.join('\n');
}

export function toGo(req) {
  const headers = headerList(req);
  const hasBody = !!req.body;
  const lines = ['package main', '', 'import (', '\t"fmt"', '\t"io"', '\t"net/http"'];
  if (hasBody) lines.push('\t"strings"');
  lines.push(')', '', 'func main() {');
  lines.push(hasBody ? `\tbody := strings.NewReader(${goStr(req.body)})` : '\tvar body io.Reader');
  lines.push(`\treq, err := http.NewRequest(${JSON.stringify(req.method)}, ${JSON.stringify(req.url)}, body)`, '\tif err != nil {', '\t\tpanic(err)', '\t}');
  for (const h of headers) lines.push(`\treq.Header.Set(${JSON.stringify(h.key)}, ${JSON.stringify(h.value)})`);
  lines.push('', '\tresp, err := http.DefaultClient.Do(req)', '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tdefer resp.Body.Close()', '',
    '\tdata, err := io.ReadAll(resp.Body)', '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tfmt.Println(resp.Status)', '\tfmt.Println(string(data))', '}');
  return lines.join('\n');
}

export function toPhp(req) {
  const headers = headerList(req);
  const lines = ['<?php', '', '$ch = curl_init();', '', 'curl_setopt_array($ch, ['];
  lines.push(`    CURLOPT_URL => ${php(req.url)},`, '    CURLOPT_RETURNTRANSFER => true,', `    CURLOPT_CUSTOMREQUEST => ${php(req.method)},`);
  if (headers.length) lines.push(`    CURLOPT_HTTPHEADER => [\n${headers.map((h) => `        ${php(`${h.key}: ${h.value}`)},`).join('\n')}\n    ],`);
  if (req.body) lines.push(`    CURLOPT_POSTFIELDS => ${php(req.body)},`);
  if (req.followRedirects) lines.push('    CURLOPT_FOLLOWLOCATION => true,');
  if (req.insecure) lines.push('    CURLOPT_SSL_VERIFYPEER => false,');
  lines.push(']);', '', '$response = curl_exec($ch);', 'if ($response === false) {', '    throw new Exception(curl_error($ch));', '}',
    '$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);', 'curl_close($ch);', '', 'echo $status . PHP_EOL . $response;');
  return lines.join('\n');
}

export function toHttpie(req) {
  const parts = ['http'];
  if (req.followRedirects) parts.push('--follow');
  if (req.insecure) parts.push('--verify=no');
  const jb = jsonBody(req);
  if (req.formFields?.length) parts.push('--form');
  else if (req.body && jb === undefined) parts.push('--raw', sq(req.body));
  if (req.auth?.type === 'basic') parts.push('-a', sq(`${req.auth.username}:${req.auth.password}`));
  parts.push(req.method, sq(req.url));
  for (const h of headerList(req).filter((x) => !(req.auth?.type === 'basic' && /^authorization$/i.test(x.key)))) {
    if (jb !== undefined && /^content-type$/i.test(h.key) && /json/i.test(h.value)) continue;
    parts.push(sq(`${h.key}:${h.value}`));
  }
  for (const f of req.formFields ?? []) parts.push(sq(`${f.key}${f.value.startsWith('@') ? '@' + f.value.slice(1) : '=' + f.value}`));
  if (jb !== undefined) {
    if (jb && typeof jb === 'object' && !Array.isArray(jb) && Object.values(jb).every((v) => typeof v === 'string')) {
      for (const [k, v] of Object.entries(jb)) parts.push(sq(`${k}=${v}`));
    } else parts.splice(1, 0, '--raw', sq(JSON.stringify(jb)));
  }
  return parts.join(' ');
}

export const GENERATORS = { 'fetch': toFetch, 'Axios': toAxios, 'Python (requests)': toPython, 'Go (net/http)': toGo, 'PHP (cURL)': toPhp, 'HTTPie': toHttpie, 'cURL': toCurl };

// Web tools for DevKit Agent: read the active tab and fetch live public JSON.
// DOM-free so the background service worker can reuse it. All browser APIs come from an injected env
// ({ fetch, chrome, now }) so everything is testable with mocks.
import { jsonPath } from './json.js';

export const FETCH_TIMEOUT_MS = 10000;
export const MAX_BODY_BYTES = 300 * 1024;
export const MAX_DATA_CHARS = 6000;

/** Build an Error the agent turns into { error, hint, code, ...data }. */
export function toolError(message, { hint, code, data } = {}) {
  return Object.assign(new Error(message), { hint, code, data });
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Check a URL the agent wants to fetch. Returns { url, origin, host, pattern } or throws a helpful error. */
export function checkFetchUrl(raw) {
  let u;
  try {
    u = new URL(String(raw ?? '').trim());
  } catch {
    throw toolError(`"${raw}" is not a valid URL.`, { hint: 'Pass a full URL including https://, e.g. "https://api.github.com/repos/OWNER/REPO".' });
  }
  const local = LOCAL_HOSTS.has(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) {
    throw toolError(`Only https:// URLs are allowed (got ${u.protocol}//).`, { hint: `Use the https:// version of the URL, e.g. "https://${u.host}${u.pathname}". Plain http is allowed only for localhost.` });
  }
  if (u.username || u.password) throw toolError('URLs with a username or password are not allowed.', { hint: 'Remove the user:password@ part. DevKit never sends credentials.' });
  return { url: u.href, origin: u.origin, host: u.hostname, pattern: `${u.protocol}//${u.hostname}/*` };
}

/** Throws a needs_permission error unless the extension may read this site. Outside the extension, there is nothing to check. */
export async function ensureHostPermission(target, env) {
  const perms = env?.chrome?.permissions;
  if (!perms?.contains) return;
  if (await perms.contains({ origins: [target.pattern] })) return;
  throw toolError(`DevKit does not have permission to read ${target.host} yet.`, {
    code: 'needs_permission',
    hint: `Ask the user to click "Allow ${target.host}" under this tool result (or add it in Settings → Allowed sites), then run the request again. Permissions can only be granted by a click.`,
    data: { origin: target.pattern, host: target.host },
  });
}

async function readBodyCapped(res, cap) {
  if (!res.body?.getReader) {
    const text = await res.text();
    return { text, tooLarge: text.length > cap };
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) { await reader.cancel().catch(() => {}); return { text: '', tooLarge: true }; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.byteLength; }
  return { text: new TextDecoder().decode(all), tooLarge: false };
}

const snippet = (s, n = 300) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

const STATUS_HINTS = {
  401: 'This API needs authentication. DevKit sends no credentials, so use a public endpoint.',
  403: 'Access was refused. Public APIs such as GitHub also return 403 when the hourly rate limit is used up; wait and try again.',
  404: 'Check the URL path and any IDs in it (owner, repo, coin id...).',
  429: 'Too many requests. Wait a minute and try again.',
};

/**
 * GET a public JSON URL. Returns { status, data, ms, content_type }.
 * Errors are thrown with a hint: bad URL, missing permission, HTTP error, timeout, too large, not JSON.
 */
export async function fetchJsonData(rawUrl, env, { timeoutMs = env?.timeoutMs ?? FETCH_TIMEOUT_MS, maxBytes = MAX_BODY_BYTES } = {}) {
  const target = checkFetchUrl(rawUrl);
  await ensureHostPermission(target, env);
  const fetchImpl = env?.fetch ?? globalThis.fetch;
  const now = env?.now ?? Date.now;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = now();
  let res;
  try {
    res = await fetchImpl(target.url, { method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: controller.signal });
  } catch (e) {
    clearTimeout(timer);
    if (controller.signal.aborted) throw toolError(`${target.host} did not answer within ${timeoutMs / 1000} s.`, { hint: 'Try again later, or use a faster or more specific endpoint.' });
    throw toolError(`Could not reach ${target.host}: ${e.message}`, { hint: 'Check the host name and your internet connection.' });
  }
  let body;
  try {
    body = await readBodyCapped(res, maxBytes);
  } catch (e) {
    clearTimeout(timer);
    if (controller.signal.aborted) throw toolError(`${target.host} did not finish sending within ${timeoutMs / 1000} s.`, { hint: 'Try again later.' });
    throw toolError(`Reading the response from ${target.host} failed: ${e.message}`);
  }
  clearTimeout(timer);
  const ms = Math.max(0, Math.round(now() - t0));
  const contentType = res.headers?.get?.('content-type') ?? '';
  if (body.tooLarge) throw toolError(`The response from ${target.host} is larger than ${Math.round(maxBytes / 1024)} KB.`, { hint: 'Use a more specific API URL (filter parameters, a single item, fewer fields).' });
  if (!res.ok) {
    throw toolError(`${target.host} returned HTTP ${res.status}.`, { hint: STATUS_HINTS[res.status] ?? (res.status >= 500 ? 'The server had a problem. Try again later.' : 'Check the URL and its query parameters.'), data: { status: res.status, body_snippet: snippet(body.text) } });
  }
  let data;
  try {
    data = JSON.parse(body.text);
  } catch {
    throw toolError(`The response from ${target.host} is not JSON (content-type: ${contentType || 'unknown'}).`, { hint: 'fetch_json only reads JSON APIs. For a web page, open it and use read_current_page.', data: { body_snippet: snippet(body.text, 200) } });
  }
  return { url: target.url, status: res.status, ms, content_type: contentType, data };
}

/** Apply a JSONPath and return a single value (or a list when several nodes match). */
export function selectJson(data, path) {
  let nodes;
  try {
    nodes = jsonPath(data, path);
  } catch (e) {
    throw toolError(`Invalid json_path "${path}": ${e.message}`, { hint: 'JSONPath starts with $, e.g. "$.stargazers_count" or "$.bitcoin.inr".' });
  }
  if (!nodes.length) {
    const keys = data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data).slice(0, 30) : [];
    throw toolError(`json_path "${path}" matched nothing in the response.`, { hint: keys.length ? `Top-level keys are: ${keys.join(', ')}. Pick one, e.g. "$.${keys[0]}".` : 'Call fetch_json without json_path to see the response shape.', data: { top_level_keys: keys } });
  }
  return nodes.length === 1 ? nodes[0].value : nodes.map((n) => n.value);
}

export async function fetchJsonTool({ url, json_path }, env) {
  const r = await fetchJsonData(url, env);
  const out = { url: r.url, status: r.status, ok: true, ms: r.ms, content_type: r.content_type };
  if (json_path) return { ...out, json_path, value: selectJson(r.data, json_path) };
  const text = JSON.stringify(r.data);
  if (text.length <= MAX_DATA_CHARS) return { ...out, data: r.data, truncated: false };
  const keys = r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? Object.keys(r.data) : [];
  return { ...out, truncated: true, top_level_keys: keys.slice(0, 60), data_preview: text.slice(0, MAX_DATA_CHARS), hint: 'The response is large. Call fetch_json again with json_path to pick only the value you need.' };
}

// ---------- read_current_page ----------

const RESTRICTED = [
  [/^(chrome|edge|brave|about|devtools|view-source|chrome-search|chrome-untrusted):/i, 'Chrome does not let extensions read its own pages'],
  [/^chrome-extension:/i, 'Extension pages cannot be read by other extensions'],
  [/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i, 'Chrome blocks extensions on the Chrome Web Store'],
  [/^file:/i, 'Local files need "Allow access to file URLs" in chrome://extensions'],
];

export const PAGE_MAX_CHARS = 8000;

/** Runs inside the page. Must be self-contained (no closures). */
export function extractPage(what, maxChars) {
  const clip = (s, n) => (s.length > n ? s.slice(0, n) : s);
  const base = { title: document.title, url: location.href };
  const selection = String(getSelection?.() ?? '');
  const text = (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n');
  if (what === 'selection') return { ...base, selection: clip(selection, maxChars + 1), full_length: selection.length };
  if (what === 'text') return { ...base, text: clip(text, maxChars + 1), full_length: text.length };
  if (what === 'links') {
    const links = [...document.querySelectorAll('a[href]')].map((a) => ({ text: (a.innerText || a.title || '').trim().slice(0, 120), href: a.href })).filter((l) => /^https?:/.test(l.href));
    return { ...base, links: links.slice(0, 50), full_length: links.length };
  }
  const description = document.querySelector('meta[name="description"],meta[property="og:description"]')?.content ?? '';
  const headings = [...document.querySelectorAll('h1,h2,h3')].map((x) => x.innerText.trim()).filter(Boolean).slice(0, 12);
  return { ...base, description, headings, selection: clip(selection, 1000), text_preview: clip(text, Math.min(1500, maxChars)), full_length: text.length };
}

export async function readCurrentPageTool({ what = 'summary', max_chars = PAGE_MAX_CHARS }, env) {
  const chrome = env?.chrome;
  if (!chrome?.tabs?.query || !chrome?.scripting?.executeScript) throw toolError('Reading the page only works inside the DevKit Chrome extension.', { hint: 'Open DevKit Agent from the Chrome side panel.' });
  const limit = Math.max(200, Math.min(20000, Math.round(max_chars)));
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) throw toolError('There is no active tab to read.', { hint: 'Click on the web page you want to read, then run again.' });
  const url = tab.url ?? tab.pendingUrl ?? '';
  for (const [re, why] of RESTRICTED) if (re.test(url)) throw toolError(`Cannot read this page (${url.split('?')[0]}): ${why}.`, { hint: 'Switch to a normal https:// web page and run again.' });
  let results;
  try {
    results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractPage, args: [what, limit] });
  } catch (e) {
    let host = '';
    try { host = new URL(url).hostname; } catch { /* unknown */ }
    throw toolError(`DevKit is not allowed to read this tab${host ? ` (${host})` : ''}: ${e.message}`, {
      code: host ? 'needs_permission' : undefined,
      hint: `Click the DevKit toolbar icon while on this page (that grants one-time access), or allow ${host || 'the site'} in Settings → Allowed sites, then run again. PDFs and some special pages cannot be read.`,
      data: host ? { origin: `${new URL(url).protocol}//${host}/*`, host } : undefined,
    });
  }
  const page = results?.[0]?.result;
  if (!page) throw toolError('The page returned nothing.', { hint: 'Reload the page and try again.' });
  const out = { ...page, what, truncated: false };
  for (const k of ['selection', 'text']) {
    if (typeof out[k] === 'string' && out[k].length > limit) { out[k] = out[k].slice(0, limit); out.truncated = true; }
  }
  if (what === 'selection' && !out.selection) throw toolError('Nothing is selected on the page.', { hint: 'Ask the user to select the text first, or call read_current_page with what: "text".' });
  return out;
}

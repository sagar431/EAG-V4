// fetch_json and read_current_page, mock-only (no network, no API key).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { executeToolCall } from '../extension/src/lib/agent.js';
import { AGENT_TOOL_MAP } from '../extension/src/lib/agent-tools.js';
import { extractPage } from '../extension/src/lib/web-tools.js';
import { mockChrome, routeFetch } from './helpers/chrome.mjs';

const GH = 'https://api.github.com/repos/sagar431/EAG-V4';
const GH_PATTERN = 'https://api.github.com/*';
const call = (name, args, env) => executeToolCall({ function: { name, arguments: JSON.stringify(args) } }, AGENT_TOOL_MAP, env);
const envWith = (routes, opts = {}) => {
  const c = mockChrome({ granted: [GH_PATTERN, 'https://api.coingecko.com/*', 'http://localhost/*'], ...opts });
  const f = routeFetch(routes);
  return { env: { fetch: f.fetch, chrome: c.chrome, now: Date.now, ...(opts.env ?? {}) }, ...c, requests: f.requests };
};

test('fetch_json returns data, status and timing', async () => {
  const { env, requests } = envWith({ [GH]: { full_name: 'sagar431/EAG-V4', stargazers_count: 7 } });
  const r = await call('fetch_json', { url: GH }, env);
  assert.equal(r.ok, true);
  assert.equal(r.output.status, 200);
  assert.equal(r.output.data.stargazers_count, 7);
  assert.equal(r.output.truncated, false);
  assert.match(r.output.content_type, /json/);
  assert.equal(typeof r.output.ms, 'number');
  assert.equal(requests[0].init.credentials, 'omit');
  assert.equal(requests[0].init.method, 'GET');
});

test('fetch_json with json_path returns one value; several matches return a list', async () => {
  const { env } = envWith({ [GH]: { stargazers_count: 7, topics: ['ai', 'agents'] } });
  assert.equal((await call('fetch_json', { url: GH, json_path: '$.stargazers_count' }, env)).output.value, 7);
  assert.deepEqual((await call('fetch_json', { url: GH, json_path: '$.topics[*]' }, env)).output.value, ['ai', 'agents']);
});

test('fetch_json without permission makes no request and returns needs_permission with the origin', async () => {
  const c = mockChrome({ granted: [] });
  const f = routeFetch({ [GH]: {} });
  const r = await call('fetch_json', { url: GH }, { fetch: f.fetch, chrome: c.chrome });
  assert.equal(r.ok, false);
  assert.equal(r.output.code, 'needs_permission');
  assert.equal(r.output.origin, GH_PATTERN);
  assert.equal(r.output.host, 'api.github.com');
  assert.match(r.output.hint, /Allow api\.github\.com/);
  assert.deepEqual(r.output.example, AGENT_TOOL_MAP.get('fetch_json').example);
  assert.equal(f.requests.length, 0);
});

test('fetch_json rejects invalid and plain-http URLs, allows localhost', async () => {
  const { env } = envWith({ 'http://localhost:3000/': { ok: 1 } });
  const bad = await call('fetch_json', { url: 'not a url' }, env);
  assert.match(bad.output.error, /not a valid URL/);
  assert.match(bad.output.hint, /https:\/\//);
  const http = await call('fetch_json', { url: 'http://api.github.com/x' }, env);
  assert.match(http.output.error, /Only https/);
  assert.match(http.output.hint, /https:\/\/api\.github\.com\/x/);
  assert.equal((await call('fetch_json', { url: 'http://localhost:3000/' }, env)).output.data.ok, 1);
  assert.match((await call('fetch_json', { url: 'https://u:p@api.github.com/' }, env)).output.error, /username or password/);
});

test('fetch_json reports HTTP errors with a status-specific hint and body snippet', async () => {
  const { env } = envWith({ [GH]: { status: 404, body: '{"message":"Not Found"}' } });
  const r = await call('fetch_json', { url: GH }, env);
  assert.equal(r.ok, false);
  assert.match(r.output.error, /HTTP 404/);
  assert.match(r.output.hint, /Check the URL path/);
  assert.equal(r.output.status, 404);
  assert.match(r.output.body_snippet, /Not Found/);
  const { env: env2 } = envWith({ [GH]: { status: 403, body: 'rate limited' } });
  assert.match((await call('fetch_json', { url: GH }, env2)).output.hint, /rate limit/);
});

test('fetch_json reports non-JSON responses', async () => {
  const { env } = envWith({ [GH]: { status: 200, body: '<html>hi</html>', headers: { 'content-type': 'text/html' } } });
  const r = await call('fetch_json', { url: GH }, env);
  assert.match(r.output.error, /not JSON \(content-type: text\/html\)/);
  assert.match(r.output.hint, /read_current_page/);
});

test('fetch_json times out', async () => {
  const slow = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  const { env } = envWith({ [GH]: slow }, { env: { timeoutMs: 30 } });
  const r = await call('fetch_json', { url: GH }, env);
  assert.match(r.output.error, /did not answer within 0\.03 s/);
});

test('fetch_json refuses bodies over 300 KB and summarizes large JSON', async () => {
  const { env } = envWith({ [GH]: { status: 200, body: `"${'x'.repeat(310 * 1024)}"` } });
  assert.match((await call('fetch_json', { url: GH }, env)).output.error, /larger than 300 KB/);
  const big = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`key${i}`, 'value'.repeat(5)]));
  const { env: env2 } = envWith({ [GH]: big });
  const r = await call('fetch_json', { url: GH }, env2);
  assert.equal(r.ok, true);
  assert.equal(r.output.truncated, true);
  assert.equal(r.output.top_level_keys[0], 'key0');
  assert.match(r.output.hint, /json_path/);
  assert.equal(r.output.data, undefined);
});

test('fetch_json explains a JSONPath that matches nothing', async () => {
  const { env } = envWith({ [GH]: { stargazers_count: 7, forks: 1 } });
  const r = await call('fetch_json', { url: GH, json_path: '$.stars' }, env);
  assert.match(r.output.error, /matched nothing/);
  assert.match(r.output.hint, /stargazers_count, forks/);
});

test('fetch_json argument errors say what is expected', async () => {
  const r = await call('fetch_json', { json_path: '$.x' }, {});
  assert.equal(r.output.error, 'Invalid arguments for fetch_json');
  assert.match(r.output.details[0], /missing required property "url"/);
  assert.equal(r.output.expected, 'url: string (required), json_path?: string');
  assert.equal(r.output.example.url, 'https://api.github.com/repos/sagar431/EAG-V4');
});

// ---------- read_current_page ----------

test('read_current_page summary, selection, text and links', async () => {
  const c = mockChrome({ page: { headings: ['Docs'], text_preview: 'Hello', selection: 'eyJ.token', text: 'a'.repeat(9000), links: [{ text: 'x', href: 'https://x' }] } });
  const env = { chrome: c.chrome };
  const sum = await call('read_current_page', { what: 'summary' }, env);
  assert.equal(sum.ok, true);
  assert.equal(sum.output.title, 'Page');
  assert.equal(sum.output.url, 'https://example.com/');
  assert.deepEqual(c.calls.scripts[0].args, ['summary', 8000]);
  assert.equal(c.calls.scripts[0].target.tabId, 1);
  assert.equal((await call('read_current_page', { what: 'selection' }, env)).output.selection, 'eyJ.token');
  const text = await call('read_current_page', { what: 'text', max_chars: 1000 }, env);
  assert.equal(text.output.text.length, 1000);
  assert.equal(text.output.truncated, true);
  assert.equal((await call('read_current_page', { what: 'links' }, env)).output.links[0].href, 'https://x');
});

test('read_current_page refuses restricted pages before injecting', async () => {
  for (const url of ['chrome://settings/', 'https://chromewebstore.google.com/detail/x', 'chrome-extension://abc/panel.html']) {
    const c = mockChrome({ tab: { id: 2, url } });
    const r = await call('read_current_page', { what: 'text' }, { chrome: c.chrome });
    assert.equal(r.ok, false, url);
    assert.match(r.output.error, /Cannot read this page/);
    assert.match(r.output.hint, /normal https/);
    assert.equal(c.calls.scripts.length, 0);
  }
});

test('read_current_page: no tab, no selection, and no access', async () => {
  assert.match((await call('read_current_page', { what: 'text' }, { chrome: mockChrome({ tab: null }).chrome })).output.error, /no active tab/);
  assert.match((await call('read_current_page', { what: 'selection' }, { chrome: mockChrome({ page: { selection: '' } }).chrome })).output.hint, /select the text/);
  const denied = await call('read_current_page', { what: 'text' }, { chrome: mockChrome({ scriptError: 'Cannot access contents of the page.' }).chrome });
  assert.match(denied.output.error, /not allowed to read this tab \(example\.com\)/);
  assert.match(denied.output.hint, /Click the DevKit toolbar icon/);
  assert.equal(denied.output.code, 'needs_permission');
  assert.equal(denied.output.origin, 'https://example.com/*');
  assert.match((await call('read_current_page', { what: 'text' }, {})).output.error, /only works inside the DevKit Chrome extension/);
});

test('extractPage runs on a fake document (self-contained page function)', () => {
  const saved = { document: globalThis.document, location: globalThis.location, getSelection: globalThis.getSelection };
  globalThis.document = {
    title: 'JWT page', body: { innerText: 'Token: eyJabc\n\n\n\nend' },
    querySelector: () => ({ content: 'desc' }),
    querySelectorAll: (sel) => (sel.startsWith('a') ? [{ innerText: 'Home', href: 'https://x.dev/' }, { innerText: 'mail', href: 'mailto:a@b' }] : [{ innerText: 'Heading' }]),
  };
  globalThis.location = { href: 'https://x.dev/' };
  globalThis.getSelection = () => 'sel';
  try {
    assert.equal(extractPage('text', 100).text, 'Token: eyJabc\n\nend');
    assert.deepEqual(extractPage('links', 100).links, [{ text: 'Home', href: 'https://x.dev/' }]);
    const s = extractPage('summary', 100);
    assert.deepEqual([s.title, s.description, s.headings[0], s.selection], ['JWT page', 'desc', 'Heading', 'sel']);
    // Recompile from source with no module scope, as chrome.scripting does: outer references would throw.
    const isolated = new Function(`return (${extractPage.toString()})`)();
    assert.equal(isolated('text', 100).title, 'JWT page');
  } finally { Object.assign(globalThis, saved); }
});

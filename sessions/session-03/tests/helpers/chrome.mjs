// A fake `chrome` object for Node tests: storage, alarms, notifications, permissions, tabs, scripting.
export function mockChrome({ granted = [], tab = { id: 1, url: 'https://example.com/' }, page = {}, scriptError = null } = {}) {
  const store = {};
  const calls = { alarmsCreated: [], alarmsCleared: [], notifications: [], permissionChecks: [], scripts: [] };
  const chrome = {
    storage: {
      local: {
        get: async (k) => (typeof k === 'string' ? { [k]: structuredClone(store[k]) } : structuredClone(store)),
        set: async (obj) => { for (const [k, v] of Object.entries(obj)) store[k] = structuredClone(v); },
      },
    },
    alarms: {
      create: async (name, info) => { calls.alarmsCreated.push({ name, ...info }); },
      clear: async (name) => { calls.alarmsCleared.push(name); return true; },
    },
    notifications: { create: async (id, opts) => { calls.notifications.push({ id, ...opts }); return id; } },
    permissions: {
      contains: async ({ origins }) => { calls.permissionChecks.push(origins[0]); return origins.every((o) => granted.includes(o)); },
    },
    tabs: { query: async () => (tab ? [tab] : []) },
    scripting: {
      executeScript: async (opts) => {
        calls.scripts.push(opts);
        if (scriptError) throw new Error(scriptError);
        return [{ result: { title: 'Page', url: tab.url, ...page } }];
      },
    },
  };
  return { chrome, store, calls };
}

/** A fetch() that answers by URL. Values: an object (JSON 200), { status, body, headers } or a function. */
export function routeFetch(routes) {
  const requests = [];
  const fetch = async (url, init = {}) => {
    requests.push({ url, init });
    const key = Object.keys(routes).find((k) => url.startsWith(k));
    if (!key) throw new TypeError(`no mock route for ${url}`);
    let r = routes[key];
    if (typeof r === 'function') r = await r(url, init, requests.length);
    if (r instanceof Response) return r;
    if (r && r.status !== undefined && 'body' in r) return new Response(r.body, { status: r.status, headers: r.headers ?? { 'content-type': 'application/json' } });
    return new Response(JSON.stringify(r), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });
  };
  return { fetch, requests };
}

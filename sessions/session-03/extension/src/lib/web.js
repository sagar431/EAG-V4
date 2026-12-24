// URL, query-string, link-cleaning and GitHub URL helpers.

export function parseUrl(input) {
  const raw = input.trim();
  let url;
  try {
    url = new URL(raw);
  } catch {
    try {
      url = new URL(`https://${raw}`);
    } catch {
      throw new Error('This is not a valid URL.');
    }
  }
  const params = [...url.searchParams.entries()].map(([key, value]) => ({ key, value }));
  return {
    href: url.href,
    protocol: url.protocol.replace(/:$/, ''),
    username: decodeURIComponent(url.username),
    password: url.password ? '••••••' : '',
    hostname: url.hostname,
    port: url.port || defaultPort(url.protocol),
    host: url.host,
    origin: url.origin,
    pathname: url.pathname,
    pathSegments: url.pathname.split('/').filter(Boolean).map(decodeSafe),
    search: url.search,
    hash: url.hash,
    params,
    tld: url.hostname.includes('.') ? url.hostname.split('.').pop() : '',
    isIp: /^(\d{1,3}\.){3}\d{1,3}$|^\[.*\]$/.test(url.hostname),
  };
}

const decodeSafe = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const defaultPort = (p) => ({ 'http:': '80 (default)', 'https:': '443 (default)', 'ftp:': '21 (default)', 'ws:': '80 (default)', 'wss:': '443 (default)' }[p] ?? '');

export const TRACKING_PARAMS = [
  /^utm_/i, /^mtm_/i, /^pk_/i, /^hsa_/i, /^_hs/i, /^mc_[ce]id$/i, /^oly_(anon|enc)_id$/i,
  /^vero_(conv|id)$/i, /^__s$/i, /^_ga$/i, /^_gl$/i, /^yclid$/i, /^dclid$/i, /^gclid$/i,
  /^gclsrc$/i, /^gbraid$/i, /^wbraid$/i, /^fbclid$/i, /^msclkid$/i, /^twclid$/i,
  /^ttclid$/i, /^li_fat_id$/i, /^igshid$/i, /^igsh$/i, /^s_cid$/i, /^srsltid$/i,
  /^ref_src$/i, /^ref_url$/i, /^spm$/i, /^scm$/i, /^cmpid$/i, /^icid$/i, /^ncid$/i,
  /^mkt_tok$/i, /^trk$/i, /^trkCampaign$/i, /^sc_cid$/i, /^epik$/i, /^rb_clickid$/i,
  /^wickedid$/i, /^irclickid$/i, /^_openstat$/i, /^ef_id$/i, /^si$/i, /^feature$/i,
];
const AMAZON_JUNK = [/^ref$/i, /^pf_rd_/i, /^pd_rd_/i, /^content-id$/i, /^psc$/i, /^th$/i, /^qid$/i, /^sr$/i, /^sprefix$/i, /^crid$/i, /^dib/i, /^keywords$/i];

/** Remove tracking parameters. Returns the cleaned URL and the removed parameters. */
export function cleanUrl(input, { utmOnly = false, extra = [], keep = [], stripHash = false, amazon = true } = {}) {
  const url = new URL(input.trim());
  const removed = [];
  const patterns = utmOnly ? [/^utm_/i] : [...TRACKING_PARAMS, ...extra.filter(Boolean).map((e) => new RegExp(`^${e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\*/g, '.*')}$`, 'i'))];
  const isAmazon = amazon && !utmOnly && /(^|\.)amazon\.[a-z.]+$/i.test(url.hostname);
  for (const key of [...new Set([...url.searchParams.keys()])]) {
    if (keep.includes(key)) continue;
    if (patterns.some((p) => p.test(key)) || (isAmazon && AMAZON_JUNK.some((p) => p.test(key)))) {
      removed.push(...url.searchParams.getAll(key).map((v) => ({ key, value: v })));
      url.searchParams.delete(key);
    }
  }
  if (isAmazon) {
    const m = url.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
    if (m) url.pathname = `/dp/${m[1]}`;
  }
  if (url.hostname.endsWith('youtube.com') && url.searchParams.has('si')) url.searchParams.delete('si');
  if (stripHash) url.hash = '';
  let out = url.href;
  if (!url.search && out.endsWith('?')) out = out.slice(0, -1);
  return { url: out, removed };
}

export function parseQuery(input) {
  let q = input.trim();
  try {
    const u = new URL(q);
    q = u.search;
  } catch { /* plain query string */ }
  q = q.replace(/^[^?]*\?/, '').replace(/#.*$/, '');
  if (!q) return [];
  return q.split('&').filter(Boolean).map((pair) => {
    const i = pair.indexOf('=');
    const rawKey = i < 0 ? pair : pair.slice(0, i);
    const rawValue = i < 0 ? '' : pair.slice(i + 1);
    const dec = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
    return { key: dec(rawKey), value: dec(rawValue), rawKey, rawValue, hasValue: i >= 0 };
  });
}

export function buildQuery(pairs, { base = '', encodeSpacesAsPlus = false, skipEmpty = false } = {}) {
  const enc = (s) => {
    const e = encodeURIComponent(s);
    return encodeSpacesAsPlus ? e.replace(/%20/g, '+') : e;
  };
  const qs = pairs
    .filter((p) => p.key !== '' && (!skipEmpty || p.value !== ''))
    .map((p) => `${enc(p.key)}=${enc(p.value ?? '')}`)
    .join('&');
  if (!base) return qs ? `?${qs}` : '';
  const [noHash, hash] = base.split('#');
  const sep = noHash.includes('?') ? (noHash.endsWith('?') || noHash.endsWith('&') ? '' : '&') : '?';
  return `${noHash}${qs ? sep + qs : ''}${hash !== undefined ? `#${hash}` : ''}`;
}

export function buildUtm(base, { source, medium, campaign, term, content, id, lowercase = true }) {
  if (!base.trim()) throw new Error('Enter the website URL.');
  const url = new URL(base.trim().match(/^[a-z][a-z0-9+.-]*:/i) ? base.trim() : `https://${base.trim()}`);
  const set = (k, v) => {
    if (v && v.trim()) {
      let val = v.trim();
      if (lowercase) val = val.toLowerCase();
      url.searchParams.set(k, val.replace(/\s+/g, '_'));
    }
  };
  if (!source?.trim()) throw new Error('utm_source is required.');
  set('utm_source', source);
  set('utm_medium', medium);
  set('utm_campaign', campaign);
  set('utm_term', term);
  set('utm_content', content);
  set('utm_id', id);
  return url.href;
}

export function parseGitHubUrl(input) {
  const s = input.trim();
  let owner;
  let repo;
  let rest = [];
  let host = 'github.com';
  const ssh = s.match(/^git@([^:]+):([^/]+)\/(.+?)(?:\.git)?\/?$/);
  if (ssh) {
    [, host, owner, repo] = ssh;
  } else {
    const url = new URL(/^[a-z]+:\/\//i.test(s) ? s.replace(/^git\+/, '') : `https://${s}`);
    host = url.hostname;
    if (host === 'raw.githubusercontent.com') {
      const [o, r, ...p] = url.pathname.split('/').filter(Boolean);
      owner = o; repo = r; rest = ['blob', ...p];
    } else {
      const [o, r, ...p] = url.pathname.split('/').filter(Boolean);
      owner = o; repo = r?.replace(/\.git$/, ''); rest = p;
    }
    if (host === 'raw.githubusercontent.com') host = 'github.com';
  }
  if (!owner || !repo) throw new Error('Could not find an owner and repository in this URL.');
  let type = 'repository';
  let ref = '';
  let path = '';
  let number = '';
  if (['blob', 'tree', 'raw', 'blame', 'commits'].includes(rest[0])) {
    type = rest[0] === 'tree' ? 'directory' : rest[0] === 'commits' ? 'commit history' : 'file';
    ref = rest[1] ?? '';
    path = rest.slice(2).join('/');
  } else if (rest[0] === 'commit') { type = 'commit'; ref = rest[1] ?? ''; }
  else if (['pull', 'issues'].includes(rest[0])) { type = rest[0] === 'pull' ? 'pull request' : 'issue'; number = rest[1] ?? ''; }
  else if (rest[0] === 'releases') { type = 'release'; ref = rest[2] ?? ''; }
  else if (rest[0] === 'actions') type = 'actions';
  const web = `https://${host}/${owner}/${repo}`;
  const branch = ref || 'HEAD';
  const out = {
    host, owner, repo, type, ref: ref || '(default branch)', path, number,
    webUrl: web,
    httpsClone: `${web}.git`,
    sshClone: `git@${host}:${owner}/${repo}.git`,
    ghClone: `gh repo clone ${owner}/${repo}`,
    zipUrl: `${web}/archive/${ref ? `refs/heads/${ref}` : 'HEAD'}.zip`,
    apiUrl: `https://api.${host}/repos/${owner}/${repo}`,
  };
  if (path && type === 'file') {
    out.rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${path}`;
    out.blobUrl = `${web}/blob/${branch}/${path}`;
    out.historyUrl = `${web}/commits/${branch}/${path}`;
  }
  if (path && type === 'directory') out.treeUrl = `${web}/tree/${branch}/${path}`;
  if (number) out.itemUrl = `${web}/${type === 'issue' ? 'issues' : 'pull'}/${number}`;
  return out;
}

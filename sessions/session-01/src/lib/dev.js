// Developer workflow helpers: cron, SemVer, chmod, commit messages, branch names, user agents.

// ---------- Cron ----------

const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] },
  { name: 'day of week', min: 0, max: 7, names: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] },
];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MACROS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };

function parseField(str, f) {
  const values = new Set();
  for (const part of str.split(',')) {
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart === undefined ? 1 : Number(stepPart);
    if (!Number.isInteger(step) || step < 1) throw new Error(`Invalid step "${stepPart}" in ${f.name}.`);
    let lo;
    let hi;
    const toNum = (v) => {
      const up = v.toUpperCase();
      const idx = f.names?.indexOf(up);
      if (idx !== undefined && idx >= 0) return idx + (f.name === 'month' ? 1 : 0);
      const n = Number(v);
      if (!/^\d+$/.test(v) || n < f.min || n > f.max) throw new Error(`"${v}" is out of range for ${f.name} (${f.min}–${f.max}).`);
      return n;
    };
    if (rangePart === '*' || rangePart === '?') { lo = f.min; hi = f.name === 'day of week' ? 6 : f.max; }
    else if (rangePart.includes('-')) {
      const [a, b] = rangePart.split('-');
      lo = toNum(a); hi = toNum(b);
      if (lo > hi) throw new Error(`Range ${rangePart} in ${f.name} is backwards.`);
    } else { lo = toNum(rangePart); hi = stepPart !== undefined ? (f.name === 'day of week' ? 6 : f.max) : lo; }
    for (let v = lo; v <= hi; v += step) values.add(f.name === 'day of week' && v === 7 ? 0 : v);
  }
  return values;
}

export function parseCron(expr) {
  const e = expr.trim();
  const expanded = MACROS[e.toLowerCase()] ?? e;
  if (e.toLowerCase() === '@reboot') throw new Error('@reboot runs once at startup and has no schedule to preview.');
  const parts = expanded.split(/\s+/);
  if (parts.length === 6) throw new Error('This has 6 fields. Standard cron uses 5 (minute hour day month weekday); remove the seconds field.');
  if (parts.length !== 5) throw new Error(`Cron needs 5 fields; found ${parts.length}.`);
  const sets = parts.map((p, i) => parseField(p, FIELDS[i]));
  return { parts, sets, domStar: parts[2] === '*' || parts[2] === '?', dowStar: parts[4] === '*' || parts[4] === '?' };
}

const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10 < 4 ? n % 10 : 0] || 'th'}`;
const pad2 = (n) => String(n).padStart(2, '0');

function describeList(part, f, fmt) {
  if (part === '*' || part === '?') return null;
  return part.split(',').map((p) => {
    const [r, s] = p.split('/');
    const conv = (v) => {
      const idx = f.names?.indexOf(v.toUpperCase());
      const n = idx !== undefined && idx >= 0 ? idx + (f.name === 'month' ? 1 : 0) : Number(v);
      return fmt(n);
    };
    if (s) return `every ${s} ${f.name === 'day of week' ? 'days of the week' : `${f.name}s`}${r !== '*' ? ` ${r.includes('-') ? `from ${conv(r.split('-')[0])} through ${conv(r.split('-')[1])}` : `starting at ${conv(r)}`}` : ''}`;
    if (r.includes('-')) { const [a, b] = r.split('-'); return `${conv(a)} through ${conv(b)}`; }
    return conv(r);
  }).join(', ');
}

export function describeCron(expr) {
  const { parts } = parseCron(expr);
  const [min, hour, dom, mon, dow] = parts;
  let time;
  if (/^\d+$/.test(min) && /^\d+$/.test(hour)) time = `At ${pad2(hour)}:${pad2(min)}`;
  else if (min === '*' && hour === '*') time = 'Every minute';
  else if (/^\*\/\d+$/.test(min) && hour === '*') time = `Every ${min.split('/')[1]} minutes`;
  else if (/^\d+$/.test(min) && hour === '*') time = `At minute ${min} past every hour`;
  else if (/^\d+$/.test(min) && /^\*\/\d+$/.test(hour)) time = `At minute ${min} past every ${hour.split('/')[1]} hours`;
  else {
    const m = describeList(min, FIELDS[0], (n) => String(n));
    const h = describeList(hour, FIELDS[1], (n) => pad2(n));
    time = `${m ? `At minute ${m}` : 'Every minute'}${h ? ` past hour ${h}` : ''}`;
  }
  const bits = [time];
  const d = describeList(dom, FIELDS[2], ord);
  const w = describeList(dow, FIELDS[4], (n) => DAYS[n % 7]);
  if (d && w) bits.push(`on the ${d} of the month or on ${w}`);
  else if (d) bits.push(`on the ${d} day of the month`);
  else if (w) bits.push(`on ${w}`);
  const mo = describeList(mon, FIELDS[3], (n) => MONTHS[n - 1]);
  if (mo) bits.push(`in ${mo}`);
  return `${bits.join(', ')}.`;
}

/** Next run times. Uses local time unless utc is true. Standard cron OR semantics for day-of-month/day-of-week. */
export function nextRuns(expr, count = 10, from = new Date(), { utc = false } = {}) {
  const { sets, domStar, dowStar } = parseCron(expr);
  const [mins, hours, doms, mons, dows] = sets;
  const get = (d) => utc
    ? { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), w: d.getUTCDay() }
    : { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), w: d.getDay() };
  const dayOk = (t) => {
    if (domStar && dowStar) return true;
    if (domStar) return dows.has(t.w);
    if (dowStar) return doms.has(t.d);
    return doms.has(t.d) || dows.has(t.w);
  };
  const out = [];
  const d = new Date(from.getTime());
  d.setSeconds(0, 0);
  d.setTime(d.getTime() + 60000);
  let guard = 0;
  while (out.length < count && guard++ < 600000) {
    const t = get(d);
    if (!mons.has(t.mo)) { if (utc) { d.setUTCMonth(d.getUTCMonth() + 1, 1); d.setUTCHours(0, 0, 0, 0); } else { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0, 0); } continue; }
    if (!dayOk(t)) { if (utc) { d.setUTCDate(d.getUTCDate() + 1); d.setUTCHours(0, 0, 0, 0); } else { d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); } continue; }
    if (!hours.has(t.h)) { if (utc) d.setUTCHours(d.getUTCHours() + 1, 0, 0, 0); else d.setHours(d.getHours() + 1, 0, 0, 0); continue; }
    if (!mins.has(t.mi)) { d.setTime(d.getTime() + 60000); continue; }
    out.push(new Date(d.getTime()));
    d.setTime(d.getTime() + 60000);
  }
  return out;
}

// ---------- SemVer ----------

const SEMVER_RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

export function parseSemver(v) {
  const m = String(v).trim().match(SEMVER_RE);
  if (!m) throw new Error(`"${v}" is not a valid semantic version (MAJOR.MINOR.PATCH).`);
  return {
    major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [],
    build: m[5] ? m[5].split('.') : [],
    version: `${m[1]}.${m[2]}.${m[3]}${m[4] ? `-${m[4]}` : ''}`,
  };
}

export const formatSemver = (s) => `${s.major}.${s.minor}.${s.patch}${s.prerelease.length ? `-${s.prerelease.join('.')}` : ''}`;

export function compareSemver(a, b) {
  const x = typeof a === 'string' ? parseSemver(a) : a;
  const y = typeof b === 'string' ? parseSemver(b) : b;
  for (const k of ['major', 'minor', 'patch']) if (x[k] !== y[k]) return x[k] > y[k] ? 1 : -1;
  if (!x.prerelease.length && y.prerelease.length) return 1;
  if (x.prerelease.length && !y.prerelease.length) return -1;
  for (let i = 0; i < Math.max(x.prerelease.length, y.prerelease.length); i++) {
    const p = x.prerelease[i];
    const q = y.prerelease[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    if (typeof p === 'number' && typeof q === 'number') return p > q ? 1 : -1;
    if (typeof p === 'number') return -1;
    if (typeof q === 'number') return 1;
    return p > q ? 1 : -1;
  }
  return 0;
}

export function bumpSemver(v, type, preid = '') {
  const s = parseSemver(v);
  const n = { ...s, prerelease: [...s.prerelease], build: [] };
  const pre = () => (preid ? [preid, 0] : [0]);
  switch (type) {
    case 'major': if (!(s.prerelease.length && s.minor === 0 && s.patch === 0)) n.major++; n.minor = 0; n.patch = 0; n.prerelease = []; break;
    case 'minor': if (!(s.prerelease.length && s.patch === 0)) n.minor++; n.patch = 0; n.prerelease = []; break;
    case 'patch': if (!s.prerelease.length) n.patch++; n.prerelease = []; break;
    case 'premajor': n.major++; n.minor = 0; n.patch = 0; n.prerelease = pre(); break;
    case 'preminor': n.minor++; n.patch = 0; n.prerelease = pre(); break;
    case 'prepatch': n.patch++; n.prerelease = pre(); break;
    case 'prerelease':
      if (!s.prerelease.length) { n.patch++; n.prerelease = pre(); break; }
      if (preid && s.prerelease[0] !== preid) { n.prerelease = pre(); break; }
      {
        const last = n.prerelease.length - 1;
        if (typeof n.prerelease[last] === 'number') n.prerelease[last]++;
        else n.prerelease.push(0);
      }
      break;
    default: throw new Error(`Unknown bump type "${type}".`);
  }
  return formatSemver(n);
}

function expandPartial(str) {
  const m = str.trim().replace(/^v/, '').match(/^(\*|x|X|\d+)(?:\.(\*|x|X|\d+))?(?:\.(\*|x|X|\d+))?(?:-([\w.-]+))?(?:\+[\w.-]+)?$/);
  if (!m) throw new Error(`Invalid version or range part "${str}".`);
  const wild = (x) => x === undefined || /^[*xX]$/.test(x);
  return { major: wild(m[1]) ? null : Number(m[1]), minor: wild(m[2]) ? null : Number(m[2]), patch: wild(m[3]) ? null : Number(m[3]), pre: m[4] ? m[4].split('.').map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [] };
}

const v = (M, m, p, pre = []) => ({ major: M, minor: m, patch: p, prerelease: pre, build: [] });

/** Convert one comparator set (space-separated) into [{op, ver}] comparators. */
function comparators(set) {
  const out = [];
  const s = set.trim().replace(/\s*-\s+/, ' - ');
  if (s === '' || s === '*' || /^[xX]$/.test(s)) return [{ op: '>=', ver: v(0, 0, 0) }];
  const hyphen = s.match(/^(\S+)\s+-\s+(\S+)$/);
  if (hyphen) {
    const a = expandPartial(hyphen[1]);
    const b = expandPartial(hyphen[2]);
    out.push({ op: '>=', ver: v(a.major ?? 0, a.minor ?? 0, a.patch ?? 0, a.pre) });
    if (b.major === null) return out;
    if (b.minor === null) out.push({ op: '<', ver: v(b.major + 1, 0, 0, [0]) });
    else if (b.patch === null) out.push({ op: '<', ver: v(b.major, b.minor + 1, 0, [0]) });
    else out.push({ op: '<=', ver: v(b.major, b.minor, b.patch, b.pre) });
    return out;
  }
  for (const tok of s.split(/\s+/)) {
    const m = tok.match(/^(\^|~>?|>=|<=|>|<|=)?(.+)$/);
    const op = m[1] ?? '';
    const p = expandPartial(m[2]);
    const M = p.major;
    const mi = p.minor;
    const pa = p.patch;
    if (op === '^') {
      if (M === null) { out.push({ op: '>=', ver: v(0, 0, 0) }); continue; }
      out.push({ op: '>=', ver: v(M, mi ?? 0, pa ?? 0, p.pre) });
      if (M > 0 || mi === null) out.push({ op: '<', ver: v(M + 1, 0, 0, [0]) });
      else if (mi > 0 || pa === null) out.push({ op: '<', ver: v(0, mi + 1, 0, [0]) });
      else out.push({ op: '<', ver: v(0, 0, pa + 1, [0]) });
    } else if (op === '~' || op === '~>') {
      if (M === null) { out.push({ op: '>=', ver: v(0, 0, 0) }); continue; }
      out.push({ op: '>=', ver: v(M, mi ?? 0, pa ?? 0, p.pre) });
      out.push({ op: '<', ver: mi === null ? v(M + 1, 0, 0, [0]) : v(M, mi + 1, 0, [0]) });
    } else if (op === '' || op === '=') {
      if (M === null) out.push({ op: '>=', ver: v(0, 0, 0) });
      else if (mi === null) { out.push({ op: '>=', ver: v(M, 0, 0) }, { op: '<', ver: v(M + 1, 0, 0, [0]) }); }
      else if (pa === null) { out.push({ op: '>=', ver: v(M, mi, 0) }, { op: '<', ver: v(M, mi + 1, 0, [0]) }); }
      else out.push({ op: '=', ver: v(M, mi, pa, p.pre) });
    } else {
      const filled = v(M ?? 0, mi ?? 0, pa ?? 0, p.pre);
      if (op === '>' && (mi === null || pa === null)) {
        out.push({ op: '>=', ver: mi === null ? v((M ?? 0) + 1, 0, 0) : v(M, mi + 1, 0) });
      } else if (op === '<=' && (mi === null || pa === null)) {
        out.push({ op: '<', ver: mi === null ? v((M ?? 0) + 1, 0, 0, [0]) : v(M, mi + 1, 0, [0]) });
      } else out.push({ op, ver: filled });
    }
  }
  return out;
}

const test = (ver, c) => {
  const r = compareSemver(ver, c.ver);
  return { '=': r === 0, '>': r > 0, '>=': r >= 0, '<': r < 0, '<=': r <= 0 }[c.op];
};

export function satisfies(version, range, { includePrerelease = false } = {}) {
  const ver = parseSemver(version);
  return range.split('||').some((set) => {
    const cs = comparators(set);
    if (!cs.every((c) => test(ver, c))) return false;
    if (ver.prerelease.length && !includePrerelease) {
      // A prerelease only matches if a comparator in the set has the same [major, minor, patch] with a prerelease.
      return cs.some((c) => c.ver.prerelease.length && !(c.ver.prerelease.length === 1 && c.ver.prerelease[0] === 0 && c.op === '<') && c.ver.major === ver.major && c.ver.minor === ver.minor && c.ver.patch === ver.patch);
    }
    return true;
  });
}

export function explainRange(range) {
  return range.split('||').map((set) => comparators(set).map((c) => `${c.op}${formatSemver(c.ver).replace(/-0$/, '-0')}`).join(' ')).join(' || ');
}

export function maxSatisfying(versions, range) {
  return versions.filter((x) => { try { return satisfies(x, range); } catch { return false; } }).sort(compareSemver).pop() ?? null;
}

// ---------- chmod ----------

const WHO = ['owner', 'group', 'others'];

export function chmodFromOctal(octal) {
  const s = String(octal).trim();
  if (!/^[0-7]{3,4}$/.test(s)) throw new Error('Enter 3 or 4 octal digits, such as 755 or 4755.');
  const digits = s.length === 4 ? s : `0${s}`;
  const special = Number(digits[0]);
  const perms = WHO.map((w, i) => {
    const n = Number(digits[i + 1]);
    return { who: w, read: !!(n & 4), write: !!(n & 2), execute: !!(n & 1) };
  });
  return { special: { setuid: !!(special & 4), setgid: !!(special & 2), sticky: !!(special & 1) }, perms };
}

export function chmodToOctal({ special = {}, perms }) {
  const sp = (special.setuid ? 4 : 0) + (special.setgid ? 2 : 0) + (special.sticky ? 1 : 0);
  const body = perms.map((p) => (p.read ? 4 : 0) + (p.write ? 2 : 0) + (p.execute ? 1 : 0)).join('');
  return sp ? `${sp}${body}` : body;
}

export function chmodSymbolic({ special = {}, perms }) {
  return perms.map((p, i) => {
    let x = p.execute ? 'x' : '-';
    if (i === 0 && special.setuid) x = p.execute ? 's' : 'S';
    if (i === 1 && special.setgid) x = p.execute ? 's' : 'S';
    if (i === 2 && special.sticky) x = p.execute ? 't' : 'T';
    return `${p.read ? 'r' : '-'}${p.write ? 'w' : '-'}${x}`;
  }).join('');
}

export function chmodFromSymbolic(sym) {
  const s = sym.trim().replace(/^[-dlcbps]/, (m) => (sym.trim().length === 10 ? '' : m));
  if (!/^[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]$/.test(s)) throw new Error('Expected 9 characters such as rwxr-xr-x.');
  const perms = WHO.map((w, i) => {
    const t = s.slice(i * 3, i * 3 + 3);
    return { who: w, read: t[0] === 'r', write: t[1] === 'w', execute: /[xst]/.test(t[2]) };
  });
  return { special: { setuid: /[sS]/.test(s[2]), setgid: /[sS]/.test(s[5]), sticky: /[tT]/.test(s[8]) }, perms };
}

export function umaskResult(umask) {
  const u = String(umask).trim().padStart(3, '0').slice(-3);
  if (!/^[0-7]{3}$/.test(u)) throw new Error('A umask is 3 octal digits, such as 022.');
  const apply = (base) => [...base].map((d, i) => (Number(d) & ~Number(u[i])) & 7).join('');
  return { files: apply('666'), directories: apply('777') };
}

// ---------- Conventional commits & branch names ----------

export const COMMIT_TYPES = [
  ['feat', 'A new feature'], ['fix', 'A bug fix'], ['docs', 'Documentation only'], ['style', 'Formatting, no code change'],
  ['refactor', 'Code change that neither fixes a bug nor adds a feature'], ['perf', 'Performance improvement'],
  ['test', 'Adding or correcting tests'], ['build', 'Build system or dependencies'], ['ci', 'CI configuration'],
  ['chore', 'Maintenance that does not touch src or tests'], ['revert', 'Reverts a previous commit'],
];

export function buildCommit({ type, scope = '', breaking = false, subject, body = '', breakingDescription = '', footers = '', issues = '' }) {
  if (!type) throw new Error('Choose a commit type.');
  const subj = subject.trim().replace(/\.$/, '');
  if (!subj) throw new Error('Write a short description.');
  const header = `${type}${scope.trim() ? `(${scope.trim()})` : ''}${breaking ? '!' : ''}: ${subj.charAt(0).toLowerCase()}${subj.slice(1)}`;
  const warnings = [];
  if (header.length > 72) warnings.push(`The header is ${header.length} characters; aim for 72 or fewer.`);
  if (/^(added|fixed|changed|updated)\b/i.test(subj)) warnings.push('Use the imperative mood, for example "add" instead of "added".');
  const parts = [header];
  if (body.trim()) parts.push(wrap(body.trim(), 72));
  const foot = [];
  if (breaking && breakingDescription.trim()) foot.push(`BREAKING CHANGE: ${breakingDescription.trim()}`);
  if (issues.trim()) foot.push(...issues.split(/[\s,]+/).filter(Boolean).map((i) => `Refs: ${i.startsWith('#') || /[A-Z]+-\d+/.test(i) ? i : `#${i}`}`));
  if (footers.trim()) foot.push(footers.trim());
  if (foot.length) parts.push(foot.join('\n'));
  return { message: parts.join('\n\n'), warnings };
}

function wrap(text, width) {
  return text.split('\n').map((para) => {
    const words = para.split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > width && cur) { lines.push(cur); cur = w; } else cur = `${cur} ${w}`.trim();
    }
    if (cur) lines.push(cur);
    return lines.join('\n');
  }).join('\n');
}

export function branchName({ type = 'feature', ticket = '', description = '', maxLength = 60, separator = '/', lowercaseTicket = false }) {
  const slug = description.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'for', 'on', 'with']);
  const words = slug.split('-').filter((w, i, arr) => w && (arr.length <= 4 || !STOP.has(w)));
  let t = ticket.trim().replace(/[^A-Za-z0-9-]/g, '');
  if (lowercaseTicket) t = t.toLowerCase();
  const prefix = type ? `${type}${separator}` : '';
  let name = `${prefix}${t ? `${t}-` : ''}${words.join('-')}`.replace(/-+$/, '');
  if (name.length > maxLength) {
    name = name.slice(0, maxLength);
    name = name.slice(0, Math.max(name.lastIndexOf('-'), prefix.length + t.length)).replace(/-+$/, '');
  }
  if (!name || name === prefix) throw new Error('Enter a ticket ID or description.');
  return name.replace(/\.{2,}|@\{|[~^:?*[\\\s]/g, '-');
}

// ---------- User agent ----------

export function parseUserAgent(ua) {
  const s = ua.trim();
  const out = { browser: 'Unknown', browserVersion: '', engine: 'Unknown', engineVersion: '', os: 'Unknown', osVersion: '', device: 'Desktop', vendor: '', model: '', bot: false };
  if (!s) return out;
  const bot = s.match(/(Googlebot|bingbot|DuckDuckBot|Baiduspider|YandexBot|Slurp|facebookexternalhit|Twitterbot|LinkedInBot|Applebot|GPTBot|ClaudeBot|PerplexityBot|AhrefsBot|SemrushBot|curl|Wget|python-requests|PostmanRuntime|HeadlessChrome|axios|node-fetch|Go-http-client)[/ ]?([\d.]*)/i);
  if (bot) { out.bot = true; out.browser = bot[1]; out.browserVersion = bot[2]; out.device = 'Bot / tool'; }
  const tests = [
    [/Edg(?:e|A|iOS)?\/([\d.]+)/, 'Microsoft Edge'], [/OPR\/([\d.]+)/, 'Opera'], [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'],
    [/Vivaldi\/([\d.]+)/, 'Vivaldi'], [/YaBrowser\/([\d.]+)/, 'Yandex Browser'], [/UCBrowser\/([\d.]+)/, 'UC Browser'],
    [/Brave\/([\d.]+)/, 'Brave'], [/FxiOS\/([\d.]+)/, 'Firefox'], [/CriOS\/([\d.]+)/, 'Chrome'], [/Firefox\/([\d.]+)/, 'Firefox'],
    [/Chrome\/([\d.]+)/, 'Chrome'], [/Version\/([\d.]+).*Safari/, 'Safari'], [/MSIE ([\d.]+)/, 'Internet Explorer'], [/Trident\/.*rv:([\d.]+)/, 'Internet Explorer'],
  ];
  if (!bot) for (const [re, name] of tests) { const m = s.match(re); if (m) { out.browser = name; out.browserVersion = m[1]; break; } }
  if (/Gecko\/\d/.test(s) && /Firefox/.test(s)) { out.engine = 'Gecko'; out.engineVersion = s.match(/rv:([\d.]+)/)?.[1] ?? ''; }
  else if (/AppleWebKit/.test(s)) {
    const chromeV = s.match(/Chrome\/(\d+)/)?.[1];
    if (chromeV && !/iPhone|iPad|iPod/.test(s)) { out.engine = 'Blink'; out.engineVersion = chromeV; }
    else { out.engine = 'WebKit'; out.engineVersion = s.match(/AppleWebKit\/([\d.]+)/)?.[1] ?? ''; }
  } else if (/Trident/.test(s)) { out.engine = 'Trident'; out.engineVersion = s.match(/Trident\/([\d.]+)/)?.[1] ?? ''; }
  let m;
  if ((m = s.match(/Windows NT ([\d.]+)/))) { out.os = 'Windows'; out.osVersion = { '10.0': '10 / 11', '6.3': '8.1', '6.2': '8', '6.1': '7', '6.0': 'Vista', '5.1': 'XP' }[m[1]] ?? m[1]; }
  else if ((m = s.match(/(?:iPhone|CPU) OS ([\d_]+)/))) { out.os = 'iOS'; out.osVersion = m[1].replace(/_/g, '.'); }
  else if ((m = s.match(/Android ([\d.]+)/))) { out.os = 'Android'; out.osVersion = m[1]; }
  else if ((m = s.match(/Mac OS X ([\d_.]+)/))) { out.os = 'macOS'; out.osVersion = m[1].replace(/_/g, '.'); }
  else if (/CrOS/.test(s)) out.os = 'ChromeOS';
  else if (/Linux/.test(s)) out.os = /Ubuntu/.test(s) ? 'Ubuntu' : 'Linux';
  if (/iPad/.test(s) || (/Android/.test(s) && !/Mobile/.test(s)) || /Tablet/.test(s)) out.device = 'Tablet';
  else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/.test(s)) out.device = 'Mobile';
  else if (/SmartTV|SMART-TV|HbbTV|AppleTV|CrKey/.test(s)) out.device = 'TV';
  if (/iPhone|iPad|iPod|Macintosh/.test(s)) out.vendor = 'Apple';
  const model = s.match(/Android [\d.]+; (?:[a-z]{2}[-_][a-z]{2}; )?([^;)]+?)(?: Build|\))/i);
  if (model && !/^(Linux|U|wv|K)$/i.test(model[1].trim())) {
    out.model = model[1].trim();
    if (/^SM-|Samsung/i.test(out.model)) out.vendor = 'Samsung';
    else if (/Pixel/i.test(out.model)) out.vendor = 'Google';
    else if (/Redmi|Mi |POCO/i.test(out.model)) out.vendor = 'Xiaomi';
    else if (/OnePlus|CPH|KB2/i.test(out.model)) out.vendor = 'OnePlus';
  }
  if (/iPhone/.test(s)) out.model = 'iPhone';
  if (/iPad/.test(s)) out.model = 'iPad';
  return out;
}

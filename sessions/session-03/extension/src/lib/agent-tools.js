// DevKit functions exposed to the LLM as tools (OpenAI-style function calling).
// Every tool is read-only and runs locally: it computes a value and returns JSON. Nothing is sent anywhere.
import { parseTimeInput, timeFormats, dateDiff } from './time.js';
import { describeCron, nextRuns, bumpSemver, satisfies, compareSemver, parseSemver, chmodFromOctal, chmodSymbolic, chmodFromSymbolic, chmodToOctal } from './dev.js';
import { decodeJwt, timingStatus } from './jwt.js';
import { base64Encode, base64Decode, urlEncode, urlDecode } from './encoding.js';
import { parseUrl, cleanUrl } from './web.js';
import { parseJson, formatJson, jsonPath } from './json.js';
import { findMatches } from './regex.js';
import { digest, encodeDigest, uuidV4, uuidV7 } from './crypto.js';
import * as T from './text.js';
import { diffLines, unifiedDiff } from './diff.js';
import { cidrInfo, ipv4Formats, parseIpAny } from './network.js';
import { parseColor, colorFormats, contrastRatio, parseBigInt, formatBigInt } from './design.js';
import { convertUnits, units } from './units.js';
import { fetchJsonTool, readCurrentPageTool } from './web-tools.js';
import { createWatchTool, listWatchesTool, cancelWatchTool } from './watch.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const CASES = { camel: T.toCamel, pascal: T.toPascal, snake: T.toSnake, kebab: T.toKebab, constant: T.toConstant, title: (s) => T.toTitle(s), sentence: T.toSentence, lower: T.toLower, upper: T.toUpper, slug: (s) => T.slugify(s) };

function unitFamily(unit) {
  return Object.keys(units).find((f) => Object.hasOwn(units[f], unit));
}

export const AGENT_TOOLS = [
  {
    name: 'read_current_page',
    description: 'Read the web page the user is looking at (the active tab): its title, URL and either a summary, the selected text, the visible text, or its links. Use this when the user says "this page" or asks about something on screen.',
    parameters: obj({
      what: str('What to read: "summary" (title, headings, short text preview), "selection" (text the user selected), "text" (visible page text) or "links"', { enum: ['summary', 'selection', 'text', 'links'] }),
      max_chars: { type: 'integer', description: 'Maximum characters of text to return (200-20000, default 8000)', minimum: 200, maximum: 20000 },
    }, ['what']),
    example: { what: 'text', max_chars: 8000 },
    run: (args, env) => readCurrentPageTool(args, env),
  },
  {
    name: 'fetch_json',
    description: 'GET live data from a public JSON API over https (e.g. GitHub, CoinGecko) and return the status, response time and JSON. Pass json_path (JSONPath such as "$.stargazers_count") to return only one value. No credentials are sent. The user must have allowed the site once.',
    parameters: obj({
      url: str('Full https:// URL of a public JSON API'),
      json_path: str('Optional JSONPath starting with $ to pick one value, e.g. "$.bitcoin.inr"'),
    }, ['url']),
    example: { url: 'https://api.github.com/repos/sagar431/EAG-V4', json_path: '$.stargazers_count' },
    run: (args, env) => fetchJsonTool(args, env),
  },
  {
    name: 'create_watch',
    description: 'Keep checking a value from a public JSON API in the background and send a Chrome notification once when the condition is met (value goes above/below a threshold, equals it, or changes). Checks immediately and returns the current value. Use fetch_json first to find the right json_path.',
    parameters: obj({
      url: str('Full https:// URL of the JSON API to check'),
      json_path: str('JSONPath of the value to watch, starting with $, e.g. "$.stargazers_count"'),
      condition: str('When to notify', { enum: ['above', 'below', 'equals', 'changes'] }),
      threshold: { type: 'number', description: 'Number to compare with. Required unless condition is "changes".' },
      interval_minutes: { type: 'integer', description: 'How often to check, 1-1440 minutes (default 5)', minimum: 1, maximum: 1440 },
      label: str('Short name shown in the notification, e.g. "EAG-V4 stars"'),
    }, ['url', 'json_path', 'condition', 'label']),
    example: { url: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=inr', json_path: '$.bitcoin.inr', condition: 'below', threshold: 5000000, interval_minutes: 5, label: 'Bitcoin below ₹50 lakh' },
    run: (args, env) => createWatchTool(args, env),
  },
  {
    name: 'list_watches',
    description: 'List the background watches with their condition, last value and status (active, triggered, error, cancelled).',
    parameters: { type: 'object', properties: {}, required: [] },
    example: {},
    run: (args, env) => listWatchesTool(args, env),
  },
  {
    name: 'cancel_watch',
    description: 'Stop a background watch by its id (get ids from list_watches or create_watch).',
    parameters: obj({ id: str('The watch id') }),
    example: { id: 'w1abc2def3' },
    run: (args, env) => cancelWatchTool(args, env),
  },
  {
    name: 'timestamp_convert',
    description: 'Convert a Unix timestamp (seconds or milliseconds) or a date string to ISO 8601, RFC 2822 and other formats, optionally in an IANA time zone such as Asia/Kolkata.',
    parameters: obj({ value: str('Timestamp or date, e.g. "1700000000" or "2024-06-10T08:00:00Z"'), time_zone: str('IANA time zone. Use "UTC" if not specified.') }, ['value']),
    run: ({ value, time_zone = 'UTC' }) => {
      const { date, detectedUnit } = parseTimeInput(String(value));
      const f = timeFormats(date, time_zone || 'UTC');
      return { detected_unit: detectedUnit, unix_seconds: f.unixSeconds, iso8601_utc: f.iso8601Utc, iso8601_in_zone: f.iso8601Zone, time_zone, readable: f.readable, rfc2822: f.rfc2822, iso_week: f.isoWeek };
    },
  },
  {
    name: 'date_difference',
    description: 'Exact difference between two dates or timestamps in days, hours, minutes and seconds.',
    parameters: obj({ from: str('Start date or timestamp'), to: str('End date or timestamp') }),
    run: ({ from, to }) => dateDiff(parseTimeInput(String(from)).date, parseTimeInput(String(to)).date),
  },
  {
    name: 'cron_explain',
    description: 'Check a 5-field cron expression, describe it in plain English and list its next run times in UTC. Reports valid=false with the reason if it is invalid.',
    parameters: obj({ expression: str('Cron expression, e.g. "30 9 * * 1-5"'), count: { type: 'integer', description: 'How many next runs to list (1-10)' } }, ['expression']),
    run: ({ expression, count = 5 }) => {
      try {
        return { valid: true, description: describeCron(expression), next_runs_utc: nextRuns(expression, Math.min(10, Math.max(1, count)), new Date(), { utc: true }).map((d) => d.toISOString()) };
      } catch (e) { return { valid: false, reason: e.message }; }
    },
  },
  {
    name: 'jwt_decode',
    description: 'Decode a JSON Web Token: header, payload claims and whether exp/nbf/iat are in the past. Does not verify the signature.',
    parameters: obj({ token: str('The JWT, optionally starting with "Bearer "') }),
    run: ({ token }) => { const d = decodeJwt(token); return { header: d.header, payload: d.payload, timing: timingStatus(d.payload).map((t) => t.text) }; },
  },
  {
    name: 'base64_encode',
    description: 'Encode UTF-8 text as Base64 (or URL-safe Base64).',
    parameters: obj({ text: str('Text to encode'), url_safe: { type: 'boolean', description: 'Use the URL-safe alphabet without padding' } }, ['text']),
    run: ({ text, url_safe = false }) => ({ base64: base64Encode(text, { urlSafe: url_safe, padding: !url_safe }) }),
  },
  {
    name: 'base64_decode',
    description: 'Decode Base64, Base64URL or a data: URL back to UTF-8 text.',
    parameters: obj({ text: str('Base64 text') }),
    run: ({ text }) => ({ text: base64Decode(text) }),
  },
  {
    name: 'url_encode',
    description: 'Percent-encode text for use in a URL component.',
    parameters: obj({ text: str('Text to encode') }),
    run: ({ text }) => ({ encoded: urlEncode(text) }),
  },
  {
    name: 'url_decode',
    description: 'Decode percent-encoded text (also turns + into spaces).',
    parameters: obj({ text: str('Percent-encoded text') }),
    run: ({ text }) => ({ decoded: urlDecode(text) }),
  },
  {
    name: 'url_parse',
    description: 'Split a URL into protocol, host, port, path, fragment and decoded query parameters.',
    parameters: obj({ url: str('The URL') }),
    run: ({ url }) => { const p = parseUrl(url); return { protocol: p.protocol, hostname: p.hostname, port: p.port, pathname: p.pathname, hash: p.hash, query_params: p.params }; },
  },
  {
    name: 'url_clean',
    description: 'Remove tracking parameters (utm_*, fbclid, gclid and others) from a URL.',
    parameters: obj({ url: str('The URL') }),
    run: ({ url }) => { const r = cleanUrl(url); return { clean_url: r.url, removed: r.removed.map((x) => x.key) }; },
  },
  {
    name: 'json_validate',
    description: 'Check whether text is valid JSON. Returns the error message with line and column if it is not.',
    parameters: obj({ json: str('The JSON text') }),
    run: ({ json }) => { try { parseJson(json); return { valid: true }; } catch (e) { return { valid: false, error: e.message, line: e.line, column: e.column, hint: e.hint || undefined }; } },
  },
  {
    name: 'json_format',
    description: 'Pretty-print JSON, optionally sorting keys.',
    parameters: obj({ json: str('The JSON text'), sort_keys: { type: 'boolean', description: 'Sort object keys alphabetically' } }, ['json']),
    run: ({ json, sort_keys = false }) => ({ formatted: formatJson(json, { indent: 2, sortKeys: sort_keys }) }),
  },
  {
    name: 'json_query',
    description: 'Run a JSONPath query such as $.store.book[?(@.price < 10)].title against JSON and return the matching values.',
    parameters: obj({ json: str('The JSON text'), path: str('JSONPath expression starting with $') }),
    run: ({ json, path }) => { const nodes = jsonPath(parseJson(json), path); return { count: nodes.length, values: nodes.map((n) => n.value), paths: nodes.map((n) => n.path) }; },
  },
  {
    name: 'regex_find',
    description: 'Find every match of a JavaScript regular expression in text, with capture groups.',
    parameters: obj({ pattern: str('Regex pattern without slashes'), flags: str('Flags such as "gi". "g" is always added.'), text: str('Text to search') }, ['pattern', 'text']),
    run: ({ pattern, flags = '', text }) => { const m = findMatches(pattern, flags.includes('g') ? flags : `${flags}g`, text, 200); return { count: m.length, matches: m.map((x) => ({ match: x.match, index: x.index, groups: x.groups })) }; },
  },
  {
    name: 'hash_text',
    description: 'Hash UTF-8 text with SHA-1, SHA-256, SHA-384 or SHA-512. Returns lowercase hex.',
    parameters: obj({ text: str('Text to hash'), algorithm: str('Hash algorithm', { enum: ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] }) }),
    run: async ({ text, algorithm }) => ({ algorithm, hex: encodeDigest(await digest(algorithm, text), 'hex') }),
  },
  {
    name: 'text_case',
    description: 'Convert text to camel, pascal, snake, kebab, constant, title, sentence, lower, upper case, or to a URL slug.',
    parameters: obj({ text: str('Text to convert'), to: str('Target case', { enum: Object.keys(CASES) }) }),
    run: ({ text, to }) => ({ result: CASES[to](text) }),
  },
  {
    name: 'text_stats',
    description: 'Count characters, words, lines and UTF-8 bytes in text.',
    parameters: obj({ text: str('The text') }),
    run: ({ text }) => T.textStats(text),
  },
  {
    name: 'text_diff',
    description: 'Compare two texts line by line. Returns added/removed line counts and a unified diff.',
    parameters: obj({ original: str('Original text'), changed: str('Changed text') }),
    run: ({ original, changed }) => ({ ...diffLines(original, changed).stats, unified_diff: unifiedDiff(original, changed) }),
  },
  {
    name: 'subnet_info',
    description: 'IPv4 CIDR calculator: network, broadcast, netmask, host range, usable host count, scope.',
    parameters: obj({ cidr: str('IPv4 CIDR such as 192.168.1.10/24') }),
    run: ({ cidr }) => { const i = cidrInfo(cidr); return { cidr: i.cidr, network: i.network, broadcast: i.broadcast, netmask: i.netmask, wildcard: i.wildcard, first_host: i.firstHost, last_host: i.lastHost, total_addresses: i.totalAddresses, usable_hosts: i.usableHosts, scope: i.scope }; },
  },
  {
    name: 'ip_convert',
    description: 'Convert an IPv4 address between dotted, integer, hex and binary forms, and report its scope (private, public, ...).',
    parameters: obj({ ip: str('IPv4 as dotted, integer, 0x hex or binary') }),
    run: ({ ip }) => { const f = ipv4Formats(parseIpAny(ip)); return { dotted: f.dotted, integer: f.integer, hex: f.hex, binary: f.binary, ipv4_mapped_ipv6: f.ipv4Mapped, scope: f.scope }; },
  },
  {
    name: 'color_convert',
    description: 'Convert a CSS color (hex, rgb(), hsl(), oklch() or a name) to HEX, RGB, HSL, HSV and OKLCH.',
    parameters: obj({ color: str('The color') }),
    run: ({ color }) => { const f = colorFormats(parseColor(color)); return { hex: f.hex, rgb: f.rgb, hsl: f.hsl, hsv: f.hsv, oklch: f.oklch }; },
  },
  {
    name: 'contrast_check',
    description: 'WCAG 2 contrast ratio between a text color and a background color, with AA/AAA pass results.',
    parameters: obj({ foreground: str('Text color'), background: str('Background color') }),
    run: ({ foreground, background }) => { const r = contrastRatio(parseColor(foreground), parseColor(background)); return { ratio: r.ratio, aa_normal_text: r.normalAA, aaa_normal_text: r.normalAAA, aa_large_text: r.largeAA, ui_components: r.uiAA }; },
  },
  {
    name: 'semver',
    description: 'Semantic versioning: "bump" a version (major/minor/patch/prerelease), "compare" two versions, or check if a version "satisfies" an npm range.',
    parameters: obj({
      operation: str('What to do', { enum: ['bump', 'compare', 'satisfies'] }),
      version: str('The version, e.g. 1.4.2'),
      other: str('bump: major|minor|patch|premajor|preminor|prepatch|prerelease. compare: the other version. satisfies: the npm range.'),
    }),
    run: ({ operation, version, other }) => {
      if (operation === 'bump') return { next: bumpSemver(version, other) };
      if (operation === 'compare') { const c = compareSemver(version, other); return { result: c < 0 ? `${version} < ${other}` : c > 0 ? `${version} > ${other}` : `${version} = ${other}` }; }
      parseSemver(version);
      return { satisfies: satisfies(version, other) };
    },
  },
  {
    name: 'chmod_convert',
    description: 'Convert Unix permissions between octal (755) and symbolic (rwxr-xr-x) notation.',
    parameters: obj({ value: str('Octal like 644 or symbolic like rw-r--r--') }),
    run: ({ value }) => { const v = String(value).trim(); const p = /^[0-7]{3,4}$/.test(v) ? chmodFromOctal(v) : chmodFromSymbolic(v); return { octal: chmodToOctal(p), symbolic: chmodSymbolic(p) }; },
  },
  {
    name: 'number_base',
    description: 'Convert an integer of any size between bases 2 to 36 (binary, octal, decimal, hex...).',
    parameters: obj({ value: str('The number'), from_base: { type: 'integer', description: 'Base of the input (2-36)' }, to_base: { type: 'integer', description: 'Base of the output (2-36)' } }),
    run: ({ value, from_base, to_base }) => ({ result: formatBigInt(parseBigInt(String(value), from_base), to_base) }),
  },
  {
    name: 'unit_convert',
    description: `Convert a value between units of length, mass, temperature, area, volume, speed, time, data, pressure, energy or angle. Units: ${Object.values(units).flatMap(Object.keys).join(', ')}.`,
    parameters: obj({ value: { type: 'number', description: 'The amount' }, from: str('Source unit symbol, e.g. km'), to: str('Target unit symbol, e.g. mi') }),
    run: ({ value, from, to }) => {
      const family = unitFamily(from);
      if (!family || !Object.hasOwn(units[family], to)) throw new Error(`Cannot convert ${from} to ${to}.`);
      return { family, result: convertUnits(family, from, value)[to] };
    },
  },
  {
    name: 'uuid_generate',
    description: 'Generate random UUIDs (v4) or time-ordered UUIDs (v7).',
    parameters: obj({ version: str('UUID version', { enum: ['v4', 'v7'] }), count: { type: 'integer', description: 'How many (1-20)' } }, ['version']),
    run: ({ version, count = 1 }) => ({ uuids: Array.from({ length: Math.min(20, Math.max(1, count)) }, () => (version === 'v7' ? uuidV7() : uuidV4())) }),
  },
];

// Which tools give the same output for the same arguments every time. The agent uses this only to notice
// that the model is stuck repeating itself; it never caches results.
const RELATIVE_TIME = /\b(now|today|yesterday|tomorrow)\b/i;
const absoluteTime = (...keys) => (args) => keys.every((k) => args[k] === undefined || !RELATIVE_TIME.test(String(args[k])));
const NOT_DETERMINISTIC = {
  read_current_page: 'the page can change between calls',
  fetch_json: 'live data',
  create_watch: 'creates a new watch every time',
  list_watches: 'watch status changes in the background',
  cancel_watch: 'changes stored state',
  uuid_generate: 'random output',
  cron_explain: 'next run times depend on the current time',
  jwt_decode: 'expiry text ("expires in …") depends on the current time',
};
const DETERMINISTIC_IF = { timestamp_convert: absoluteTime('value'), date_difference: absoluteTime('from', 'to') };
for (const t of AGENT_TOOLS) {
  if (Object.hasOwn(NOT_DETERMINISTIC, t.name)) t.deterministic = false;
  else t.deterministic = DETERMINISTIC_IF[t.name] ?? true;
}

// Valid arguments shown in error messages, so the model can fix its call.
const EXAMPLES = {
  timestamp_convert: { value: '1700000000', time_zone: 'Asia/Kolkata' },
  date_difference: { from: '2025-01-01T00:00:00Z', to: '2025-01-10T12:00:00Z' },
  cron_explain: { expression: '30 9 * * 1-5', count: 3 },
  jwt_decode: { token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig' },
  base64_encode: { text: 'Hello' }, base64_decode: { text: 'SGVsbG8=' },
  url_encode: { text: 'a b&c' }, url_decode: { text: 'a%20b%26c' },
  url_parse: { url: 'https://example.com/a?x=1' }, url_clean: { url: 'https://example.com/?id=1&utm_source=x' },
  json_validate: { json: '{"a":1}' }, json_format: { json: '{"b":1,"a":2}', sort_keys: true },
  json_query: { json: '{"items":[{"price":5}]}', path: '$.items[*].price' },
  regex_find: { pattern: '\\d+', flags: 'g', text: 'a1 b22' },
  hash_text: { text: 'abc', algorithm: 'SHA-256' }, text_case: { text: 'user id', to: 'camel' }, text_stats: { text: 'Hello world' },
  text_diff: { original: 'a\nb', changed: 'a\nc' }, subnet_info: { cidr: '192.168.1.10/24' }, ip_convert: { ip: '192.168.1.1' },
  color_convert: { color: '#1e90ff' }, contrast_check: { foreground: '#767676', background: '#ffffff' },
  semver: { operation: 'bump', version: '1.4.2', other: 'minor' }, chmod_convert: { value: '755' },
  number_base: { value: 'ff', from_base: 16, to_base: 2 }, unit_convert: { value: 5, from: 'km', to: 'mi' }, uuid_generate: { version: 'v4', count: 1 },
};
for (const t of AGENT_TOOLS) if (!t.example && EXAMPLES[t.name]) t.example = EXAMPLES[t.name];

export const AGENT_TOOL_MAP = new Map(AGENT_TOOLS.map((t) => [t.name, t]));

/** Tool definitions in the OpenAI / OpenRouter format. */
export const toolDefinitions = (tools = AGENT_TOOLS) => tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));

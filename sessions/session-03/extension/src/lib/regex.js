// Regular-expression helpers: compile, match, replace, split, extract and a pattern library.

export function compile(pattern, flags = '') {
  const uniq = [...new Set(flags.replace(/[^dgimsuyv]/g, ''))].join('');
  try {
    return new RegExp(pattern, uniq);
  } catch (err) {
    throw new Error(String(err.message).replace(/^Invalid regular expression: /, ''));
  }
}

/** Return every match with index, groups and named groups. Caps at `limit` to stay responsive. */
export function findMatches(pattern, flags, text, limit = 5000) {
  const re = compile(pattern, flags.includes('g') ? flags : `${flags}g`);
  const out = [];
  if (!pattern) return out;
  for (const m of text.matchAll(re)) {
    out.push({
      match: m[0],
      index: m.index,
      end: m.index + m[0].length,
      groups: m.slice(1),
      named: m.groups ? { ...m.groups } : null,
    });
    if (out.length >= limit) break;
    if (!flags.includes('g')) break;
  }
  return out;
}

export function replaceAll(pattern, flags, text, replacement) {
  const re = compile(pattern, flags);
  return text.replace(re, replacement);
}

export function splitBy(pattern, flags, text, { removeEmpty = false, trim = false, limit } = {}) {
  const re = compile(pattern, flags.replace('g', ''));
  let parts = text.split(re, limit || undefined).filter((p) => p !== undefined);
  if (trim) parts = parts.map((p) => p.trim());
  if (removeEmpty) parts = parts.filter((p) => p !== '');
  return parts;
}

export function extract(pattern, flags, text, { group = 0, unique = false, sort = false } = {}) {
  const matches = findMatches(pattern, flags.includes('g') ? flags : `${flags}g`, text, 100000);
  let values = matches.map((m) => {
    if (group === 0 || group === '0' || group === '') return m.match;
    if (/^\d+$/.test(String(group))) return m.groups[Number(group) - 1] ?? '';
    return m.named?.[group] ?? '';
  });
  if (unique) values = [...new Set(values)];
  if (sort) values.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return values;
}

/** Explain common regex tokens in plain language. */
export function explain(pattern) {
  const out = [];
  const tokens = pattern.match(/\\[dDwWsSbBnrtfv0]|\\p\{[^}]+\}|\\.|\[\^?(?:\\.|[^\]])*\]|\(\?<[^>]+>|\(\?[:=!]|\(\?<[=!]|[()|^$.*+?]|\{\d+(?:,\d*)?\}|./g) ?? [];
  const desc = {
    '\\d': 'a digit 0–9', '\\D': 'any non-digit', '\\w': 'a word character (letter, digit or _)',
    '\\W': 'any non-word character', '\\s': 'whitespace', '\\S': 'any non-whitespace character',
    '\\b': 'a word boundary', '\\B': 'a non-word boundary', '\\n': 'a newline', '\\t': 'a tab',
    '\\r': 'a carriage return', '^': 'start of input (or line with m flag)', '$': 'end of input (or line with m flag)',
    '.': 'any character except a newline (unless s flag)', '*': 'zero or more of the previous token',
    '+': 'one or more of the previous token', '?': 'optional previous token, or makes a quantifier lazy',
    '|': 'or', '(': 'start capture group', ')': 'end group', '(?:': 'start non-capturing group',
    '(?=': 'lookahead: followed by', '(?!': 'negative lookahead: not followed by',
    '(?<=': 'lookbehind: preceded by', '(?<!': 'negative lookbehind: not preceded by',
  };
  for (const t of tokens) {
    let d = desc[t];
    if (!d && t.startsWith('(?<')) d = `start named group "${t.slice(3, -1)}"`;
    else if (!d && t.startsWith('[')) d = t[1] === '^' ? `any character not in ${t}` : `one character from ${t}`;
    else if (!d && t.startsWith('{')) {
      const m = t.match(/\{(\d+)(,(\d*))?\}/);
      d = m[2] === undefined ? `exactly ${m[1]} times` : m[3] ? `between ${m[1]} and ${m[3]} times` : `${m[1]} or more times`;
    } else if (!d && t.startsWith('\\p')) d = `a character with Unicode property ${t.slice(3, -1)}`;
    else if (!d && t.startsWith('\\')) d = `the literal character "${t.slice(1)}"`;
    else if (!d) d = `the literal "${t}"`;
    out.push({ token: t, description: d });
  }
  return out;
}

export const PATTERNS = [
  { name: 'Email address', category: 'Web', pattern: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}', flags: 'g', sample: 'Contact ana@example.com or ops+alerts@corp.co.uk', note: 'Practical pattern; full RFC 5322 validation is not practical with a regex.' },
  { name: 'URL (http/https)', category: 'Web', pattern: 'https?:\\/\\/[\\w.-]+(?:\\.[\\w-]+)+(?::\\d+)?(?:[\\/?#][^\\s"\'<>]*)?', flags: 'g', sample: 'See https://example.com/docs?q=1#top and http://localhost.dev:8080/x' },
  { name: 'Domain name', category: 'Web', pattern: '\\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}\\b', flags: 'gi', sample: 'api.example.com, sub.domain.co.in' },
  { name: 'IPv4 address', category: 'Network', pattern: '\\b(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)(?:\\.(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)){3}\\b', flags: 'g', sample: '10.0.0.1 192.168.1.254 999.1.1.1' },
  { name: 'IPv6 address (common forms)', category: 'Network', pattern: '\\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\\b|\\b(?:[0-9a-fA-F]{1,4}:){1,7}:|::(?:[0-9a-fA-F]{1,4}:){0,6}[0-9a-fA-F]{1,4}\\b', flags: 'g', sample: '2001:0db8:85a3:0000:0000:8a2e:0370:7334 and ::1' },
  { name: 'MAC address', category: 'Network', pattern: '\\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\\b', flags: 'g', sample: '00:1A:2B:3C:4D:5E' },
  { name: 'ISO date (YYYY-MM-DD)', category: 'Date & time', pattern: '\\b\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])\\b', flags: 'g', sample: 'Due 2025-03-14, not 2025-13-01' },
  { name: 'Year-month (YYYY-MM)', category: 'Date & time', pattern: '\\d{4}-\\d{2}', flags: 'g', sample: 'due 2025-03 or 2025-04' },
  { name: 'ISO 8601 date-time', category: 'Date & time', pattern: '\\b\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?(?:Z|[+-]\\d{2}:?\\d{2})?\\b', flags: 'g', sample: '2024-06-01T12:30:00Z and 2024-06-01T12:30:00.123+05:30' },
  { name: 'Date (DD/MM/YYYY)', category: 'Date & time', pattern: '\\b(?:0?[1-9]|[12]\\d|3[01])\\/(?:0?[1-9]|1[0-2])\\/\\d{4}\\b', flags: 'g', sample: '14/03/2025 and 1/2/2024' },
  { name: '24-hour time', category: 'Date & time', pattern: '\\b(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?\\b', flags: 'g', sample: '09:30, 23:59:59, 24:00' },
  { name: 'Phone number (international)', category: 'Contact', pattern: '\\+?\\d{1,3}[\\s.-]?\\(?\\d{2,4}\\)?[\\s.-]?\\d{3,4}[\\s.-]?\\d{3,4}', flags: 'g', sample: '+91 98765 43210, (555) 123-4567' },
  { name: 'Indian PIN code', category: 'Contact', pattern: '\\b[1-9]\\d{5}\\b', flags: 'g', sample: 'Bengaluru 560001' },
  { name: 'US ZIP code', category: 'Contact', pattern: '\\b\\d{5}(?:-\\d{4})?\\b', flags: 'g', sample: '94105 and 10001-1234' },
  { name: 'UUID', category: 'Identifiers', pattern: '\\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}\\b', flags: 'g', sample: 'id=3f1c2a8e-5b7d-4c9a-8e2f-1a2b3c4d5e6f' },
  { name: 'Hex color', category: 'Design', pattern: '#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\\b', flags: 'g', sample: 'color: #fff; background: #1e90ffcc;' },
  { name: 'CSS rgb()/rgba()', category: 'Design', pattern: 'rgba?\\(\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*(?:,\\s*(?:0|1|0?\\.\\d+))?\\s*\\)', flags: 'gi', sample: 'rgb(255, 0, 0) and rgba(0,0,0,.5)' },
  { name: 'Semantic version', category: 'Development', pattern: '\\bv?(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-([\\da-zA-Z-]+(?:\\.[\\da-zA-Z-]+)*))?(?:\\+([\\da-zA-Z-]+(?:\\.[\\da-zA-Z-]+)*))?\\b', flags: 'g', sample: 'v1.2.3, 2.0.0-rc.1+build.5' },
  { name: 'Git commit SHA', category: 'Development', pattern: '\\b[0-9a-f]{7,40}\\b', flags: 'g', sample: 'fixed in 3e4f5a6 and 9fceb02d0ae598e95dc970b74767f19372d61af8' },
  { name: 'JWT', category: 'Development', pattern: 'eyJ[A-Za-z0-9_-]+\\.eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]*', flags: 'g', sample: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc' },
  { name: 'HTML tag', category: 'Development', pattern: '<\\/?([a-zA-Z][\\w-]*)\\b[^>]*>', flags: 'g', sample: '<div class="a"><br/></div>' },
  { name: 'Trailing whitespace', category: 'Text', pattern: '[ \\t]+$', flags: 'gm', sample: 'line with spaces   \nclean line' },
  { name: 'Duplicate words', category: 'Text', pattern: '\\b(\\w+)\\s+\\1\\b', flags: 'gi', sample: 'This is is a test test.' },
  { name: 'Hashtag', category: 'Social', pattern: '#[\\p{L}\\p{N}_]+', flags: 'gu', sample: 'Loving #AI and #EAGv4' },
  { name: 'Mention (@handle)', category: 'Social', pattern: '(?<![\\w@])@[A-Za-z0-9_]{1,30}', flags: 'g', sample: 'Thanks @karpathy and @theschoolofai' },
  { name: 'Strong password', category: 'Validation', pattern: '^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^\\w\\s]).{12,}$', flags: 'gm', sample: 'weakpass\nStr0ng!Passw0rd' },
  { name: 'Credit card number (format)', category: 'Validation', pattern: '\\b(?:\\d[ -]?){13,19}\\b', flags: 'g', sample: '4111 1111 1111 1111', note: 'Checks format only. Use the Luhn checksum to validate.' },
  { name: 'Indian PAN', category: 'Validation', pattern: '\\b[A-Z]{5}\\d{4}[A-Z]\\b', flags: 'g', sample: 'ABCDE1234F' },
  { name: 'Indian GSTIN', category: 'Validation', pattern: '\\b\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\\b', flags: 'g', sample: '29ABCDE1234F1Z5' },
  { name: 'Number (int or decimal)', category: 'Numbers', pattern: '-?\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b', flags: 'g', sample: 'x=-12.5, y=3e8, z=42' },
  { name: 'Currency amount', category: 'Numbers', pattern: '[$€£₹¥]\\s?\\d{1,3}(?:[,\\s]\\d{3})*(?:\\.\\d{2})?', flags: 'g', sample: 'Price ₹1,299.00 or $ 45.99' },
  { name: 'Percentage', category: 'Numbers', pattern: '-?\\d+(?:\\.\\d+)?%', flags: 'g', sample: 'Up 12.5% and down -3%' },
];

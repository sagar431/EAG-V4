// Text transformations, encoders and inspectors. Pure functions, no DOM.

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export const utf8Encode = (s) => encoder.encode(s);
export function utf8Decode(bytes) {
  try {
    return decoder.decode(bytes);
  } catch {
    throw new Error('The bytes are not valid UTF-8.');
  }
}

const perLine = (fn) => (s) => s.split('\n').map(fn).join('\n');

/** Split an identifier or phrase into words, handling camelCase, acronyms and separators. */
export function words(s) {
  return s
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

export const toCamel = perLine((l) =>
  words(l).map((w, i) => (i === 0 ? w.toLowerCase() : cap(w))).join(''));
export const toPascal = perLine((l) => words(l).map(cap).join(''));
export const toSnake = perLine((l) => words(l).map((w) => w.toLowerCase()).join('_'));
export const toKebab = perLine((l) => words(l).map((w) => w.toLowerCase()).join('-'));
export const toConstant = perLine((l) => words(l).map((w) => w.toUpperCase()).join('_'));
export const toDot = perLine((l) => words(l).map((w) => w.toLowerCase()).join('.'));
export const toPath = perLine((l) => words(l).map((w) => w.toLowerCase()).join('/'));
export const toLower = (s) => s.toLowerCase();
export const toUpper = (s) => s.toUpperCase();

const SMALL_WORDS = new Set(
  'a an and as at but by en for if in nor of on or per the to v vs via'.split(' '));

export function toTitle(s, { smallWords = true } = {}) {
  return s.split('\n').map((line) => {
    const parts = line.toLowerCase().split(/(\s+)/);
    const idx = parts.map((p, i) => (/\S/.test(p) ? i : -1)).filter((i) => i >= 0);
    const first = idx[0];
    const last = idx[idx.length - 1];
    return parts.map((p, i) => {
      if (!/\S/.test(p)) return p;
      const bare = p.replace(/[^\p{L}]/gu, '');
      if (smallWords && i !== first && i !== last && SMALL_WORDS.has(bare)) return p;
      return p.replace(/(^|[-/])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
    }).join('');
  }).join('\n');
}

export function toSentence(s) {
  return s
    .toLowerCase()
    .replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (_, pre, ch) => pre + ch.toUpperCase())
    .replace(/\bi\b/g, 'I');
}

export function slugify(s, { separator = '-', maxLength = 0, lowercase = true } = {}) {
  return s.split('\n').map((line) => {
    let out = line.normalize('NFKD').replace(/\p{M}/gu, '')
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .join(separator);
    if (lowercase) out = out.toLowerCase();
    if (maxLength > 0 && out.length > maxLength) {
      out = out.slice(0, maxLength);
      const cut = out.lastIndexOf(separator);
      if (cut > maxLength / 2) out = out.slice(0, cut);
    }
    return out;
  }).join('\n');
}

const INVISIBLES = new Map([
  ['\u00A0', 'NBSP'], ['\u200B', 'ZWSP'], ['\u200C', 'ZWNJ'], ['\u200D', 'ZWJ'],
  ['\u2060', 'WJ'], ['\uFEFF', 'BOM'], ['\u00AD', 'SHY'], ['\u2028', 'LSEP'],
  ['\u2029', 'PSEP'], ['\u202F', 'NNBSP'], ['\u2009', 'THINSP'], ['\u200A', 'HAIRSP'],
  ['\u2002', 'ENSP'], ['\u2003', 'EMSP'], ['\u3000', 'IDSP'], ['\u180E', 'MVS'],
  ['\u200E', 'LRM'], ['\u200F', 'RLM'], ['\u202A', 'LRE'], ['\u202B', 'RLE'],
  ['\u202C', 'PDF'], ['\u202D', 'LRO'], ['\u202E', 'RLO'], ['\u2066', 'LRI'],
  ['\u2067', 'RLI'], ['\u2068', 'FSI'], ['\u2069', 'PDI'],
]);

/** Returns segments describing whitespace and invisible characters plus counts. */
export function visualizeWhitespace(s) {
  const segments = [];
  const counts = { spaces: 0, tabs: 0, newlines: 0, carriageReturns: 0, invisible: 0, trailing: 0 };
  let text = '';
  const flush = () => { if (text) { segments.push({ type: 'text', value: text }); text = ''; } };
  const lines = s.split('\n');
  lines.forEach((line, li) => {
    const trailingStart = line.replace(/[\s\u200B-\u200D\u2060\uFEFF]+$/u, '').length;
    if (trailingStart < line.length) counts.trailing++;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const trailing = i >= trailingStart;
      if (ch === ' ') { flush(); counts.spaces++; segments.push({ type: 'space', value: '·', trailing }); }
      else if (ch === '\t') { flush(); counts.tabs++; segments.push({ type: 'tab', value: '→\t', trailing }); }
      else if (ch === '\r') { flush(); counts.carriageReturns++; segments.push({ type: 'cr', value: '␍', trailing }); }
      else if (INVISIBLES.has(ch)) {
        flush(); counts.invisible++;
        segments.push({ type: 'invisible', value: `[${INVISIBLES.get(ch)}]`, codePoint: ch.codePointAt(0) });
      } else text += ch;
    }
    if (li < lines.length - 1) { flush(); counts.newlines++; segments.push({ type: 'lf', value: '↵\n' }); }
  });
  flush();
  const plain = segments.map((x) => x.value).join('');
  return { segments, counts, plain };
}

export function removeInvisible(s) {
  return [...s].filter((ch) => !INVISIBLES.has(ch) || ch === '\u00A0').join('').replace(/\u00A0/g, ' ');
}

export function rot13(s) {
  return s.replace(/[a-z]/gi, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
}

const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..',
  J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.',
  S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....',
  7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..',
  "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...',
  ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-',
  '"': '.-..-.', $: '...-..-', '@': '.--.-.',
};
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));

export function toMorse(s) {
  const unknown = new Set();
  const out = s.toUpperCase().split('\n').map((line) => line.trim().split(/\s+/).filter(Boolean)
    .map((word) => [...word].map((ch) => {
      if (MORSE[ch]) return MORSE[ch];
      unknown.add(ch);
      return '#';
    }).join(' ')).join(' / ')).join('\n');
  return { output: out, unknown: [...unknown] };
}

export function fromMorse(s) {
  return s.split('\n').map((line) => line.trim().split(/\s*\/\s*|\s{3,}/).map((word) =>
    word.trim().split(/\s+/).filter(Boolean).map((code) => {
      const c = code.replace(/[·•]/g, '.').replace(/[–—_]/g, '-');
      return MORSE_REV[c] ?? '#';
    }).join('')).join(' ')).join('\n');
}

// ---- Byte-oriented representations (UTF-8) ----

export function toHex(s, { separator = ' ', uppercase = false, prefix = false } = {}) {
  const parts = [...utf8Encode(s)].map((b) => {
    let h = b.toString(16).padStart(2, '0');
    if (uppercase) h = h.toUpperCase();
    return prefix ? `0x${h}` : h;
  });
  return parts.join(separator);
}

export function hexToBytes(hex) {
  const clean = hex.replace(/0x/gi, '').replace(/[\s:,\-]/g, '');
  if (!clean) return new Uint8Array();
  if (/[^0-9a-f]/i.test(clean)) throw new Error('Input contains characters that are not hexadecimal digits.');
  if (clean.length % 2) throw new Error('Hex input must contain an even number of digits.');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

export const fromHex = (hex) => utf8Decode(hexToBytes(hex));

export const toBinary = (s, sep = ' ') =>
  [...utf8Encode(s)].map((b) => b.toString(2).padStart(8, '0')).join(sep);

export function fromBinary(bin) {
  const clean = bin.replace(/[\s,]/g, '');
  if (/[^01]/.test(clean)) throw new Error('Binary input may contain only 0, 1 and whitespace.');
  if (clean.length % 8) throw new Error(`Binary input has ${clean.length} bits, which is not a multiple of 8.`);
  const bytes = new Uint8Array(clean.length / 8);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 8, 8), 2);
  return utf8Decode(bytes);
}

export const toDecimalBytes = (s, sep = ' ') => [...utf8Encode(s)].join(sep);
export const toOctalBytes = (s, sep = ' ') =>
  [...utf8Encode(s)].map((b) => b.toString(8).padStart(3, '0')).join(sep);

function parseNumberList(input, radix, label) {
  const tokens = input.split(/[\s,;]+/).filter(Boolean);
  const bytes = tokens.map((t) => {
    const clean = radix === 8 ? t.replace(/^0o/i, '') : t;
    const re = radix === 8 ? /^[0-7]+$/ : /^\d+$/;
    if (!re.test(clean)) throw new Error(`"${t}" is not a valid ${label} number.`);
    const n = parseInt(clean, radix);
    if (n > 255) throw new Error(`${t} is larger than one byte (255).`);
    return n;
  });
  return utf8Decode(Uint8Array.from(bytes));
}

export const fromDecimalBytes = (s) => parseNumberList(s, 10, 'decimal');
export const fromOctalBytes = (s) => parseNumberList(s, 8, 'octal');

// ---- Unicode ----

export function unicodeEscape(s, { all = false, style = 'u' } = {}) {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (!all && cp >= 0x20 && cp < 0x7f) { out += ch; continue; }
    if (style === 'braces') out += `\\u{${cp.toString(16).toUpperCase()}}`;
    else if (style === 'css') out += `\\${cp.toString(16).toUpperCase()} `;
    else if (style === 'html') out += `&#x${cp.toString(16).toUpperCase()};`;
    else {
      for (let i = 0; i < ch.length; i++) {
        out += `\\u${ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`;
      }
    }
  }
  return out;
}

export function unicodeUnescape(s) {
  return s.replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|&#x([0-9a-fA-F]+);|&#(\d+);|\\([nrtbfv0\\'"])/g,
    (m, braces, u4, x2, hx, dec, esc) => {
      if (braces) return String.fromCodePoint(parseInt(braces, 16));
      if (u4) return String.fromCharCode(parseInt(u4, 16));
      if (x2) return String.fromCharCode(parseInt(x2, 16));
      if (hx) return String.fromCodePoint(parseInt(hx, 16));
      if (dec) return String.fromCodePoint(parseInt(dec, 10));
      return { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0', '\\': '\\', "'": "'", '"': '"' }[esc];
    });
}

export const toCodePoints = (s, sep = ' ') =>
  [...s].map((ch) => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(sep);

export function fromCodePoints(s) {
  const tokens = s.match(/(?:U\+|0x)?[0-9a-fA-F]+/gi) ?? [];
  return tokens.map((t) => {
    const cp = parseInt(t.replace(/^(U\+|0x)/i, ''), 16);
    if (cp > 0x10ffff) throw new Error(`${t} is outside the Unicode range.`);
    return String.fromCodePoint(cp);
  }).join('');
}

const CATEGORIES = [
  ['Lu', 'Uppercase letter'], ['Ll', 'Lowercase letter'], ['Lt', 'Titlecase letter'],
  ['Lm', 'Modifier letter'], ['Lo', 'Other letter'], ['Mn', 'Nonspacing mark'],
  ['Mc', 'Spacing mark'], ['Me', 'Enclosing mark'], ['Nd', 'Decimal number'],
  ['Nl', 'Letter number'], ['No', 'Other number'], ['Pc', 'Connector punctuation'],
  ['Pd', 'Dash punctuation'], ['Ps', 'Open punctuation'], ['Pe', 'Close punctuation'],
  ['Pi', 'Initial punctuation'], ['Pf', 'Final punctuation'], ['Po', 'Other punctuation'],
  ['Sm', 'Math symbol'], ['Sc', 'Currency symbol'], ['Sk', 'Modifier symbol'],
  ['So', 'Other symbol'], ['Zs', 'Space separator'], ['Zl', 'Line separator'],
  ['Zp', 'Paragraph separator'], ['Cc', 'Control'], ['Cf', 'Format'],
  ['Cs', 'Surrogate'], ['Co', 'Private use'], ['Cn', 'Unassigned'],
].map(([c, n]) => [c, n, new RegExp(`^\\p{${c}}$`, 'u')]);

const SCRIPTS = ['Latin', 'Greek', 'Cyrillic', 'Armenian', 'Hebrew', 'Arabic', 'Devanagari',
  'Bengali', 'Gurmukhi', 'Gujarati', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Thai',
  'Georgian', 'Hangul', 'Hiragana', 'Katakana', 'Han', 'Ethiopic', 'Khmer', 'Mongolian',
  'Tibetan', 'Sinhala', 'Common', 'Inherited'].map((s) => [s, new RegExp(`^\\p{Script=${s}}$`, 'u')]);

export function inspectCharacters(s, limit = 2000) {
  const out = [];
  for (const ch of s) {
    if (out.length >= limit) break;
    const cp = ch.codePointAt(0);
    const cat = CATEGORIES.find(([, , re]) => re.test(ch)) ?? ['Cn', 'Unassigned'];
    const script = SCRIPTS.find(([, re]) => re.test(ch));
    out.push({
      char: ch,
      codePoint: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
      decimal: cp,
      utf8: [...utf8Encode(ch)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' '),
      utf16: [...Array(ch.length).keys()].map((i) => ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join(' '),
      category: `${cat[0]} — ${cat[1]}`,
      script: script ? script[0] : 'Other',
      htmlEntity: `&#x${cp.toString(16).toUpperCase()};`,
    });
  }
  return out;
}

// ---- Base32 (RFC 4648) ----

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32EncodeBytes(bytes, { padding = true } = {}) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  if (padding) while (out.length % 8) out += '=';
  return out;
}

export function base32DecodeBytes(s) {
  const clean = s.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error(`"${ch}" is not a valid Base32 character.`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

export const base32Encode = (s, opts) => base32EncodeBytes(utf8Encode(s), opts);
export const base32Decode = (s) => utf8Decode(base32DecodeBytes(s));

// ---- HTML entities ----

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0', copy: '©', reg: '®',
  trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“',
  rdquo: '”', bull: '•', middot: '·', deg: '°', plusmn: '±', times: '×', divide: '÷',
  euro: '€', pound: '£', yen: '¥', cent: '¢', sect: '§', para: '¶', laquo: '«', raquo: '»',
  iexcl: '¡', iquest: '¿', frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²',
  sup3: '³', micro: 'µ', acute: '´', cedil: '¸', uml: '¨', macr: '¯', ordf: 'ª', ordm: 'º',
  not: '¬', shy: '\u00AD', brvbar: '¦', curren: '¤', larr: '←', rarr: '→', uarr: '↑',
  darr: '↓', harr: '↔', lArr: '⇐', rArr: '⇒', hArr: '⇔', infin: '∞', ne: '≠', le: '≤',
  ge: '≥', asymp: '≈', equiv: '≡', sum: '∑', prod: '∏', radic: '√', minus: '−',
  part: '∂', nabla: '∇', isin: '∈', notin: '∉', cap: '∩', cup: '∪', int: '∫', there4: '∴',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ',
  mu: 'μ', pi: 'π', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Alpha: 'Α', Beta: 'Β',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ',
  Omega: 'Ω', agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å',
  aelig: 'æ', ccedil: 'ç', egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì',
  iacute: 'í', icirc: 'î', iuml: 'ï', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô',
  otilde: 'õ', ouml: 'ö', oslash: 'ø', ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü',
  yacute: 'ý', yuml: 'ÿ', szlig: 'ß', Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã',
  Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç', Egrave: 'È', Eacute: 'É', Ecirc: 'Ê',
  Euml: 'Ë', Ntilde: 'Ñ', Ouml: 'Ö', Oslash: 'Ø', Uuml: 'Ü', thinsp: '\u2009',
  ensp: '\u2002', emsp: '\u2003', zwj: '\u200D', zwnj: '\u200C', dagger: '†', Dagger: '‡',
  permil: '‰', prime: '′', Prime: '″', spades: '♠', clubs: '♣', hearts: '♥', diams: '♦',
  check: '✓', star: '☆', starf: '★',
};
const NAMED_REV = Object.fromEntries(Object.entries(NAMED).map(([k, v]) => [v, k]));

export function htmlEncode(s, { mode = 'minimal', named = true } = {}) {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '"') out += '&quot;';
    else if (ch === "'") out += '&#x27;';
    else if (mode === 'all' && (cp > 0x7e || (cp < 0x20 && ch !== '\n' && ch !== '\t' && ch !== '\r'))) {
      out += named && NAMED_REV[ch] ? `&${NAMED_REV[ch]};` : `&#x${cp.toString(16).toUpperCase()};`;
    } else out += ch;
  }
  return out;
}

export function htmlDecode(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, ent) => {
    if (ent[0] === '#') {
      const cp = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      if (!Number.isFinite(cp) || cp > 0x10ffff || cp === 0) return '\uFFFD';
      return String.fromCodePoint(cp);
    }
    return NAMED[ent] ?? m;
  });
}

export const regexEscape = (s) => s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

export function textStats(s) {
  return {
    characters: [...s].length,
    words: (s.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length,
    lines: s ? s.split('\n').length : 0,
    bytes: utf8Encode(s).length,
  };
}

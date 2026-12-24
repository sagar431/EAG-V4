// Color conversions (HEX/RGB/HSL/HSV/OKLCH), WCAG contrast, CSS unit and layout math, number bases.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, dp = 0) => Number(v.toFixed(dp));

export function parseColor(input) {
  const s = input.trim().toLowerCase();
  if (NAMED[s]) return parseColor(NAMED[s]);
  let m = s.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? round(parseInt(h.slice(6, 8), 16) / 255, 3) : 1 };
  }
  const num = '([+-]?\\d*\\.?\\d+(?:e[+-]?\\d+)?)';
  const sep = '\\s*[,\\s]\\s*';
  const alpha = `(?:\\s*[,/]\\s*${num}(%)?)?`;
  m = s.match(new RegExp(`^rgba?\\(\\s*${num}(%)?${sep}${num}(%)?${sep}${num}(%)?${alpha}\\s*\\)$`));
  if (m) {
    const ch = (v, pct) => clamp(pct ? (Number(v) * 255) / 100 : Number(v), 0, 255);
    return { r: round(ch(m[1], m[2])), g: round(ch(m[3], m[4])), b: round(ch(m[5], m[6])), a: m[7] === undefined ? 1 : clamp(m[8] ? Number(m[7]) / 100 : Number(m[7]), 0, 1) };
  }
  m = s.match(new RegExp(`^hsla?\\(\\s*${num}(deg|turn|rad)?${sep}${num}%?${sep}${num}%?${alpha}\\s*\\)$`));
  if (m) {
    let h = Number(m[1]);
    if (m[2] === 'turn') h *= 360;
    if (m[2] === 'rad') h = (h * 180) / Math.PI;
    const rgb = hslToRgb(h, Number(m[3]), Number(m[4]));
    return { ...rgb, a: m[5] === undefined ? 1 : clamp(m[6] ? Number(m[5]) / 100 : Number(m[5]), 0, 1) };
  }
  m = s.match(new RegExp(`^hsva?\\(\\s*${num}${sep}${num}%?${sep}${num}%?\\s*\\)$`));
  if (m) return { ...hsvToRgb(Number(m[1]), Number(m[2]), Number(m[3])), a: 1 };
  m = s.match(new RegExp(`^oklch\\(\\s*${num}(%)?\\s+${num}(%)?\\s+${num}(deg)?(?:\\s*/\\s*${num}(%)?)?\\s*\\)$`));
  if (m) {
    const L = m[2] ? Number(m[1]) / 100 : Number(m[1]);
    const C = m[4] ? (Number(m[3]) / 100) * 0.4 : Number(m[3]);
    const rgb = oklchToRgb(L, C, Number(m[5]));
    return { ...rgb, a: m[7] === undefined ? 1 : clamp(m[8] ? Number(m[7]) / 100 : Number(m[7]), 0, 1) };
  }
  throw new Error('Unrecognized color. Try #1e90ff, rgb(30 144 255), hsl(210 100% 56%), oklch(0.65 0.18 250) or a CSS name.');
}

export function rgbToHex({ r, g, b, a = 1 }, { alwaysAlpha = false } = {}) {
  const h = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}${a < 1 || alwaysAlpha ? h(a * 255) : ''}`;
}

export function rgbToHsl({ r, g, b }) {
  const R = r / 255; const G = g / 255; const B = b / 255;
  const max = Math.max(R, G, B); const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  let h = 0; let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === R) h = (G - B) / d + (G < B ? 6 : 0);
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
  }
  return { h: round(h, 1), s: round(s * 100, 1), l: round(l * 100, 1) };
}

export function hslToRgb(h, s, l) {
  const S = clamp(s, 0, 100) / 100; const L = clamp(l, 0, 100) / 100;
  const k = (n) => (n + ((h % 360) + 360) % 360 / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: round(f(0) * 255), g: round(f(8) * 255), b: round(f(4) * 255) };
}

export function rgbToHsv({ r, g, b }) {
  const R = r / 255; const G = g / 255; const B = b / 255;
  const max = Math.max(R, G, B); const min = Math.min(R, G, B);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h: round(h, 1), s: round(max ? (d / max) * 100 : 0, 1), v: round(max * 100, 1) };
}

export function hsvToRgb(h, s, v) {
  const S = clamp(s, 0, 100) / 100; const V = clamp(v, 0, 100) / 100;
  const f = (n) => { const k = (n + ((h % 360) + 360) % 360 / 60) % 6; return V - V * S * Math.max(0, Math.min(k, 4 - k, 1)); };
  return { r: round(f(5) * 255), g: round(f(3) * 255), b: round(f(1) * 255) };
}

const toLinear = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const fromLinear = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function rgbToOklab({ r, g, b }) {
  const R = toLinear(r); const G = toLinear(g); const B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export function rgbToOklch(rgb) {
  const { L, a, b } = rgbToOklab(rgb);
  const C = Math.sqrt(a * a + b * b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: round(L, 4), c: round(C, 4), h: C < 1e-4 ? 0 : round(h, 2) };
}

export function oklchToRgb(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const inGamut = [R, G, B].every((v) => v >= -0.0001 && v <= 1.0001);
  return { r: round(clamp(fromLinear(R), 0, 255)), g: round(clamp(fromLinear(G), 0, 255)), b: round(clamp(fromLinear(B), 0, 255)), inGamut };
}

export function colorFormats(rgba) {
  const { r, g, b, a } = rgba;
  const hsl = rgbToHsl(rgba);
  const hsv = rgbToHsv(rgba);
  const ok = rgbToOklch(rgba);
  const alpha = a < 1 ? ` / ${round(a, 3)}` : '';
  return {
    hex: rgbToHex(rgba),
    rgb: `rgb(${r} ${g} ${b}${alpha})`,
    rgbLegacy: a < 1 ? `rgba(${r}, ${g}, ${b}, ${round(a, 3)})` : `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${hsl.h} ${hsl.s}% ${hsl.l}%${alpha})`,
    hsv: `hsv(${hsv.h}, ${hsv.s}%, ${hsv.v}%)`,
    oklch: `oklch(${round(ok.l * 100, 2)}% ${ok.c} ${ok.h}${alpha})`,
    values: { hsl, hsv, oklch: ok },
  };
}

export function relativeLuminance({ r, g, b }) {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Composite a translucent foreground over an opaque background. */
export function composite(fg, bg) {
  const a = fg.a ?? 1;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}

export function contrastRatio(fg, bg) {
  const f = composite(fg, { ...bg, a: 1 });
  const L1 = relativeLuminance(f);
  const L2 = relativeLuminance(bg);
  const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  const r = Math.floor(ratio * 100) / 100;
  return {
    ratio: r,
    normalAA: r >= 4.5, normalAAA: r >= 7, largeAA: r >= 3, largeAAA: r >= 4.5, uiAA: r >= 3,
  };
}

/** Find the nearest lightness-adjusted foreground that meets a target contrast. */
export function suggestForeground(fg, bg, target = 4.5) {
  const { h, s } = rgbToHsl(fg);
  const bgLum = relativeLuminance(bg);
  const candidates = [];
  for (let l = 0; l <= 100; l += 0.5) {
    const c = { ...hslToRgb(h, s, l), a: 1 };
    if (contrastRatio(c, bg).ratio >= target) candidates.push({ l, c });
  }
  if (!candidates.length) return null;
  const startL = rgbToHsl(fg).l;
  candidates.sort((x, y) => Math.abs(x.l - startL) - Math.abs(y.l - startL));
  return { color: rgbToHex(candidates[0].c), direction: relativeLuminance(candidates[0].c) > bgLum ? 'lighter' : 'darker' };
}

export function palette(rgba) {
  const { h, s, l } = rgbToHsl(rgba);
  const hex = (hh, ss, ll) => rgbToHex(hslToRgb(hh, ss, ll));
  return {
    shades: [95, 85, 75, 65, 55, 45, 35, 25, 15].map((L) => hex(h, s, L)),
    complementary: [hex(h, s, l), hex(h + 180, s, l)],
    analogous: [hex(h - 30, s, l), hex(h, s, l), hex(h + 30, s, l)],
    triadic: [hex(h, s, l), hex(h + 120, s, l), hex(h + 240, s, l)],
  };
}

// ---------- CSS units ----------

export function clampCss({ minSize, maxSize, minViewport = 360, maxViewport = 1280, rootFont = 16, unit = 'rem' }) {
  if (!(maxViewport > minViewport)) throw new Error('The maximum viewport must be larger than the minimum viewport.');
  const slope = (maxSize - minSize) / (maxViewport - minViewport);
  const intercept = minSize - slope * minViewport;
  const vw = round(slope * 100, 4);
  const toUnit = (px) => (unit === 'rem' ? `${round(px / rootFont, 4)}rem` : `${round(px, 3)}px`);
  const lo = Math.min(minSize, maxSize);
  const hi = Math.max(minSize, maxSize);
  const sign = intercept < 0 ? '-' : '+';
  return {
    css: `clamp(${toUnit(lo)}, ${toUnit(intercept).replace(/^-/, '')} ${sign} ${vw}vw, ${toUnit(hi)})`.replace(/^clamp\(([^,]+), ([^ ]+) \+ /, 'clamp($1, $2 + '),
    preferred: `${toUnit(intercept)} + ${vw}vw`,
    slope,
    intercept,
    sizeAt: (vp) => clamp(intercept + slope * vp, lo, hi),
  };
}

export function pxToRem(px, root = 16) { return round(px / root, 4); }
export function remToPx(rem, root = 16) { return round(rem * root, 4); }

export function viewportUnits(px, width, height) {
  return {
    vw: round((px / width) * 100, 4), vh: round((px / height) * 100, 4),
    vmin: round((px / Math.min(width, height)) * 100, 4), vmax: round((px / Math.max(width, height)) * 100, 4),
  };
}

export function viewportToPx(value, unit, width, height) {
  const base = { vw: width, vh: height, vmin: Math.min(width, height), vmax: Math.max(width, height) }[unit];
  return round((value / 100) * base, 3);
}

export function snapToGrid(value, grid = 8) {
  const down = Math.floor(value / grid) * grid;
  const up = Math.ceil(value / grid) * grid;
  return { down, up, nearest: value - down < up - value ? down : up, scale: Array.from({ length: 16 }, (_, i) => (i + 1) * grid) };
}

export const PHI = (1 + Math.sqrt(5)) / 2;
export function goldenRatio(size) {
  const larger = size / PHI;
  return { total: size, larger: round(larger, 3), smaller: round(size - larger, 3), timesPhi: round(size * PHI, 3), dividedByPhi: round(size / PHI, 3) };
}

export function typeScale(base = 16, ratio = PHI, stepsUp = 5, stepsDown = 2) {
  const out = [];
  for (let i = stepsUp; i >= -stepsDown; i--) out.push({ step: i, px: round(base * ratio ** i, 2), rem: round((base * ratio ** i) / 16, 4) });
  return out;
}

// ---------- Number bases ----------

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

export function parseBigInt(str, base) {
  let s = str.trim().toLowerCase().replace(/[_\s,]/g, '');
  let neg = false;
  if (s.startsWith('-')) { neg = true; s = s.slice(1); }
  if (base === 16) s = s.replace(/^0x/, '');
  if (base === 2) s = s.replace(/^0b/, '');
  if (base === 8) s = s.replace(/^0o/, '');
  if (!s) throw new Error('Enter a number.');
  let n = 0n;
  const B = BigInt(base);
  for (const ch of s) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) throw new Error(`"${ch}" is not a valid digit in base ${base}.`);
    n = n * B + BigInt(d);
  }
  return neg ? -n : n;
}

export function formatBigInt(n, base) {
  if (n === 0n) return '0';
  const neg = n < 0n;
  let x = neg ? -n : n;
  const B = BigInt(base);
  let out = '';
  while (x > 0n) { out = DIGITS[Number(x % B)] + out; x /= B; }
  return (neg ? '-' : '') + out;
}

export function twosComplement(n, bits) {
  const width = BigInt(bits);
  const min = -(1n << (width - 1n));
  const max = (1n << width) - 1n;
  if (n < min || n > max) return null;
  const v = n < 0n ? (1n << width) + n : n;
  return formatBigInt(v, 2).padStart(bits, '0');
}

const NAMED = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', cyan: '#00ffff', aqua: '#00ffff',
  magenta: '#ff00ff', fuchsia: '#ff00ff', gray: '#808080', grey: '#808080', silver: '#c0c0c0', maroon: '#800000', olive: '#808000',
  lime: '#00ff00', teal: '#008080', navy: '#000080', purple: '#800080', orange: '#ffa500', pink: '#ffc0cb', brown: '#a52a2a',
  gold: '#ffd700', indigo: '#4b0082', violet: '#ee82ee', coral: '#ff7f50', salmon: '#fa8072', tomato: '#ff6347', crimson: '#dc143c',
  khaki: '#f0e68c', lavender: '#e6e6fa', beige: '#f5f5dc', ivory: '#fffff0', tan: '#d2b48c', chocolate: '#d2691e', plum: '#dda0dd',
  orchid: '#da70d6', turquoise: '#40e0d0', skyblue: '#87ceeb', steelblue: '#4682b4', royalblue: '#4169e1', dodgerblue: '#1e90ff',
  deepskyblue: '#00bfff', slategray: '#708090', darkslategray: '#2f4f4f', rebeccapurple: '#663399', hotpink: '#ff69b4',
  forestgreen: '#228b22', seagreen: '#2e8b57', limegreen: '#32cd32', darkgreen: '#006400', firebrick: '#b22222', darkred: '#8b0000',
  midnightblue: '#191970', whitesmoke: '#f5f5f5', gainsboro: '#dcdcdc', lightgray: '#d3d3d3', darkgray: '#a9a9a9', dimgray: '#696969',
  transparent: '#00000000',
};

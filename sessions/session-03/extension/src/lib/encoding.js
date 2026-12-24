// Base64 and URL encoding helpers. Pure functions, no DOM.
import { utf8Encode, utf8Decode } from './text.js';

export function bytesToBase64(bytes, { urlSafe = false, padding = true } = {}) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  let out = btoa(bin);
  if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_');
  if (!padding) out = out.replace(/=+$/, '');
  return out;
}

export function base64ToBytes(input) {
  let s = input.trim();
  const dataUrl = s.match(/^data:([^;,]*)(;[^,]*)?,(.*)$/s);
  if (dataUrl) s = dataUrl[3];
  s = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (/[^A-Za-z0-9+/=]/.test(s)) throw new Error('Input contains characters that are not valid Base64.');
  const firstPad = s.indexOf('=');
  if (firstPad >= 0 && /[^=]/.test(s.slice(firstPad))) throw new Error('Padding "=" may appear only at the end.');
  s = s.replace(/=+$/, '');
  if (s.length % 4 === 1) throw new Error('Base64 input has an invalid length.');
  s += '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const base64Encode = (s, opts) => bytesToBase64(utf8Encode(s), opts);
export const base64Decode = (s) => utf8Decode(base64ToBytes(s));

export function dataUrlMime(input) {
  const m = input.trim().match(/^data:([^;,]*)/);
  return m ? m[1] || 'text/plain' : null;
}

/** Guess a MIME type from magic bytes. */
export function sniffMime(bytes) {
  const b = bytes;
  const starts = (...sig) => sig.every((v, i) => b[i] === v);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  if (starts(0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
  if (starts(0x50, 0x4b, 0x03, 0x04)) return 'application/zip';
  if (starts(0x1f, 0x8b)) return 'application/gzip';
  if (starts(0x00, 0x00, 0x01, 0x00)) return 'image/x-icon';
  if (starts(0x49, 0x44, 0x33) || starts(0xff, 0xfb)) return 'audio/mpeg';
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'video/mp4';
  const head = new TextDecoder().decode(b.subarray(0, 256)).trimStart();
  if (/^<svg|^<\?xml[\s\S]*<svg/i.test(head)) return 'image/svg+xml';
  if (/^[{[]/.test(head)) return 'application/json';
  try {
    utf8Decode(b.subarray(0, Math.min(b.length, 4096)));
    return 'text/plain';
  } catch {
    return 'application/octet-stream';
  }
}

export function urlEncode(s, { mode = 'component', spaceAsPlus = false } = {}) {
  let out = mode === 'uri' ? encodeURI(s) : encodeURIComponent(s);
  if (mode === 'strict') {
    out = out.replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  }
  if (spaceAsPlus) out = out.replace(/%20/g, '+');
  return out;
}

export function urlDecode(s, { plusAsSpace = true } = {}) {
  const src = plusAsSpace ? s.replace(/\+/g, ' ') : s;
  try {
    return decodeURIComponent(src);
  } catch {
    // Decode valid sequences and leave malformed ones untouched.
    return src.replace(/(%[0-9a-fA-F]{2})+/g, (m) => {
      try { return decodeURIComponent(m); } catch { return m; }
    });
  }
}

export function fullyDecode(s, maxRounds = 5) {
  let cur = s;
  for (let i = 0; i < maxRounds; i++) {
    const next = urlDecode(cur, { plusAsSpace: false });
    if (next === cur) return { value: cur, rounds: i };
    cur = next;
  }
  return { value: cur, rounds: maxRounds };
}

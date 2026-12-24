// Hashing, random identifiers, TOTP and key generation using the Web Crypto API.
import { utf8Encode, base32DecodeBytes } from './text.js';
import { bytesToBase64, base64ToBytes } from './encoding.js';

const subtle = globalThis.crypto.subtle;
export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
export const toHexString = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const HASH_ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];

export async function digest(algorithm, data) {
  const bytes = typeof data === 'string' ? utf8Encode(data) : data;
  return new Uint8Array(await subtle.digest(algorithm, bytes));
}

export async function hmac(algorithm, key, data) {
  const keyBytes = typeof key === 'string' ? utf8Encode(key) : key;
  const k = await subtle.importKey('raw', keyBytes.length ? keyBytes : new Uint8Array(1), { name: 'HMAC', hash: algorithm }, false, ['sign']);
  if (!keyBytes.length) throw new Error('HMAC requires a non-empty key.');
  const bytes = typeof data === 'string' ? utf8Encode(data) : data;
  return new Uint8Array(await subtle.sign('HMAC', k, bytes));
}

export function encodeDigest(bytes, format = 'hex') {
  if (format === 'base64') return bytesToBase64(bytes);
  if (format === 'base64url') return bytesToBase64(bytes, { urlSafe: true, padding: false });
  if (format === 'HEX') return toHexString(bytes).toUpperCase();
  return toHexString(bytes);
}

/** Constant-time comparison of two hex/base64 digest strings, ignoring case for hex. */
export function digestsEqual(a, b) {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

// ---- Identifiers ----

const hex = (b) => b.toString(16).padStart(2, '0');
const formatUuid = (b) => {
  const h = [...b].map(hex).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

export function uuidV4() {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return formatUuid(b);
}

let lastV7 = { ms: 0, seq: 0 };
export function uuidV7(now = Date.now()) {
  const b = randomBytes(16);
  let ms = now;
  // Keep ordering monotonic within the same millisecond by incrementing a 12-bit counter.
  if (ms <= lastV7.ms) {
    ms = lastV7.ms;
    lastV7.seq = (lastV7.seq + 1) & 0xfff;
    if (lastV7.seq === 0) ms = ++lastV7.ms;
  } else {
    lastV7 = { ms, seq: ((b[6] & 0x0f) << 8) | b[7] };
    lastV7.seq &= 0x7ff;
  }
  lastV7.ms = ms;
  for (let i = 5; i >= 0; i--) { b[i] = ms % 256; ms = Math.floor(ms / 256); }
  b[6] = 0x70 | ((lastV7.seq >> 8) & 0x0f);
  b[7] = lastV7.seq & 0xff;
  b[8] = (b[8] & 0x3f) | 0x80;
  return formatUuid(b);
}

export function parseUuid(s) {
  const m = s.trim().toLowerCase().match(/^\{?([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})\}?$/);
  if (!m) throw new Error('Not a valid UUID.');
  const h = m.slice(1).join('');
  const version = parseInt(h[12], 16);
  const variantBits = parseInt(h[16], 16);
  const variant = variantBits >> 3 === 0 ? 'NCS' : variantBits >> 2 === 2 ? 'RFC 9562' : variantBits >> 1 === 6 ? 'Microsoft' : 'Reserved';
  const info = { canonical: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`, version, variant };
  if (h === '0'.repeat(32)) info.note = 'Nil UUID';
  if (version === 7) info.timestamp = new Date(parseInt(h.slice(0, 12), 16)).toISOString();
  if (version === 1) {
    const t = BigInt(`0x${h.slice(13, 16)}${h.slice(8, 12)}${h.slice(0, 8)}`);
    info.timestamp = new Date(Number((t - 122192928000000000n) / 10000n)).toISOString();
  }
  return info;
}

export const ALPHABETS = {
  'URL-safe (A–Z a–z 0–9 _ -)': 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict',
  'Alphanumeric': '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  'Lowercase + digits': '0123456789abcdefghijklmnopqrstuvwxyz',
  'Hex (lowercase)': '0123456789abcdef',
  'Digits only': '0123456789',
  'No look-alikes': '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz',
};

/** Unbiased random string from an alphabet using rejection sampling. */
export function randomFromAlphabet(alphabet, size) {
  const chars = [...new Set([...alphabet])];
  if (chars.length < 2) throw new Error('The alphabet needs at least two distinct characters.');
  if (chars.length > 256) throw new Error('The alphabet may contain at most 256 characters.');
  if (!(size > 0)) throw new Error('Length must be at least 1.');
  const mask = (2 << Math.floor(Math.log2(chars.length - 1))) - 1;
  const step = Math.ceil((1.6 * mask * size) / chars.length);
  let id = '';
  while (true) {
    const bytes = randomBytes(step);
    for (let i = 0; i < step; i++) {
      const idx = bytes[i] & mask;
      if (idx < chars.length) {
        id += chars[idx];
        if ([...id].length === size) return id;
      }
    }
  }
}

export const nanoid = (size = 21, alphabet = ALPHABETS['URL-safe (A–Z a–z 0–9 _ -)']) => randomFromAlphabet(alphabet, size);

/** Years of generation at `perSecond` IDs/s until a 1% collision probability. */
export function collisionYears(alphabetSize, length, perSecond = 1000) {
  const bits = length * Math.log2(alphabetSize);
  const idsFor1Percent = Math.sqrt(2 * 2 ** bits * Math.log(1 / (1 - 0.01)));
  return { bits, years: idsFor1Percent / perSecond / 3600 / 24 / 365.25 };
}

export function randomString({ length = 16, lower = true, upper = true, digits = true, symbols = false, custom = '', excludeSimilar = false } = {}) {
  let set = custom;
  if (!custom) {
    if (lower) set += 'abcdefghijklmnopqrstuvwxyz';
    if (upper) set += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (digits) set += '0123456789';
    if (symbols) set += '!@#$%^&*()-_=+[]{};:,.?/~';
  }
  if (excludeSimilar) set = set.replace(/[Il1O0o]/g, '');
  if (!set) throw new Error('Choose at least one character set.');
  return randomFromAlphabet(set, length);
}

export function secretKey(bits = 256, format = 'hex') {
  const bytes = randomBytes(bits / 8);
  if (format === 'base64') return bytesToBase64(bytes);
  if (format === 'base64url') return bytesToBase64(bytes, { urlSafe: true, padding: false });
  return toHexString(bytes);
}

// ---- TOTP (RFC 6238) ----

export function parseOtpauth(uri) {
  const url = new URL(uri.trim());
  if (url.protocol !== 'otpauth:') throw new Error('Expected an otpauth:// URI.');
  const type = url.hostname || url.pathname.split('/')[2];
  const label = decodeURIComponent(url.pathname.replace(/^\/+/, '').replace(/^totp\//, ''));
  const p = url.searchParams;
  return {
    type,
    label,
    secret: p.get('secret') ?? '',
    issuer: p.get('issuer') ?? (label.includes(':') ? label.split(':')[0] : ''),
    algorithm: (p.get('algorithm') ?? 'SHA1').toUpperCase(),
    digits: Number(p.get('digits') ?? 6),
    period: Number(p.get('period') ?? 30),
  };
}

export function buildOtpauth({ secret, label = 'user@example.com', issuer = '', algorithm = 'SHA1', digits = 6, period = 30 }) {
  const params = new URLSearchParams({ secret: secret.replace(/\s/g, '').toUpperCase() });
  if (issuer) params.set('issuer', issuer);
  if (algorithm !== 'SHA1') params.set('algorithm', algorithm);
  if (digits !== 6) params.set('digits', String(digits));
  if (period !== 30) params.set('period', String(period));
  const fullLabel = issuer && !label.includes(':') ? `${issuer}:${label}` : label;
  return `otpauth://totp/${encodeURIComponent(fullLabel).replace(/%3A/g, ':')}?${params}`;
}

export async function totp(secretBase32, { algorithm = 'SHA1', digits = 6, period = 30, time = Date.now() } = {}) {
  const key = base32DecodeBytes(secretBase32);
  if (!key.length) throw new Error('Secret is empty.');
  const counter = Math.floor(time / 1000 / period);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 0xff; c = Math.floor(c / 256); }
  const alg = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }[algorithm.replace('-', '')];
  if (!alg) throw new Error(`Unsupported algorithm ${algorithm}.`);
  const mac = await hmac(alg, key, msg);
  const off = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  const code = String(bin % 10 ** digits).padStart(digits, '0');
  const remaining = period - (Math.floor(time / 1000) % period);
  return { code, remaining, counter };
}

// ---- Key pairs ----

const pem = (label, der) => {
  const b64 = bytesToBase64(new Uint8Array(der));
  return `-----BEGIN ${label}-----\n${b64.match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;
};

export function pemToDer(text) {
  const m = text.match(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) throw new Error('No PEM block found.');
  return { label: m[1], der: base64ToBytes(m[2]) };
}

const b64u = (s) => base64ToBytes(s);

// SSH wire encoding helpers.
const u32 = (n) => Uint8Array.of((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const concat = (...parts) => {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const sshString = (data) => {
  const b = typeof data === 'string' ? utf8Encode(data) : data;
  return concat(u32(b.length), b);
};
const mpint = (bytes) => {
  let b = bytes;
  let i = 0;
  while (i < b.length - 1 && b[i] === 0) i++;
  b = b.subarray(i);
  if (b[0] & 0x80) b = concat(Uint8Array.of(0), b);
  return sshString(b);
};

const CURVES = { 'P-256': 'nistp256', 'P-384': 'nistp384', 'P-521': 'nistp521' };

function sshPublicBlob(jwk) {
  if (jwk.kty === 'OKP') return concat(sshString('ssh-ed25519'), sshString(b64u(jwk.x)));
  if (jwk.kty === 'RSA') return concat(sshString('ssh-rsa'), mpint(b64u(jwk.e)), mpint(b64u(jwk.n)));
  const curve = CURVES[jwk.crv];
  const q = concat(Uint8Array.of(4), b64u(jwk.x), b64u(jwk.y));
  return concat(sshString(`ecdsa-sha2-${curve}`), sshString(curve), sshString(q));
}

const sshKeyType = (jwk) => (jwk.kty === 'OKP' ? 'ssh-ed25519' : jwk.kty === 'RSA' ? 'ssh-rsa' : `ecdsa-sha2-${CURVES[jwk.crv]}`);

export function sshPublicKey(jwk, comment = '') {
  return `${sshKeyType(jwk)} ${bytesToBase64(sshPublicBlob(jwk))}${comment ? ` ${comment}` : ''}`;
}

/** Unencrypted OpenSSH private key (openssh-key-v1). */
export function sshPrivateKey(privJwk, pubJwk, comment = '') {
  const type = sshKeyType(pubJwk);
  let priv;
  if (pubJwk.kty === 'OKP') {
    const seed = b64u(privJwk.d);
    const pub = b64u(pubJwk.x);
    priv = concat(sshString(type), sshString(pub), sshString(concat(seed, pub)));
  } else if (pubJwk.kty === 'RSA') {
    priv = concat(sshString(type), mpint(b64u(privJwk.n)), mpint(b64u(privJwk.e)), mpint(b64u(privJwk.d)),
      mpint(b64u(privJwk.qi)), mpint(b64u(privJwk.p)), mpint(b64u(privJwk.q)));
  } else {
    const curve = CURVES[pubJwk.crv];
    const q = concat(Uint8Array.of(4), b64u(pubJwk.x), b64u(pubJwk.y));
    priv = concat(sshString(type), sshString(curve), sshString(q), mpint(b64u(privJwk.d)));
  }
  const check = randomBytes(4);
  let body = concat(check, check, priv, sshString(comment));
  const pad = (8 - (body.length % 8)) % 8;
  body = concat(body, Uint8Array.from({ length: pad }, (_, i) => i + 1));
  const blob = concat(utf8Encode('openssh-key-v1\0'), sshString('none'), sshString('none'), sshString(new Uint8Array()),
    u32(1), sshString(sshPublicBlob(pubJwk)), sshString(body));
  const b64 = bytesToBase64(blob);
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${b64.match(/.{1,70}/g).join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n`;
}

export async function sshFingerprint(jwk) {
  const d = await digest('SHA-256', sshPublicBlob(jwk));
  return `SHA256:${bytesToBase64(d).replace(/=+$/, '')}`;
}

export const KEY_TYPES = {
  'Ed25519': { name: 'Ed25519' },
  'RSA 2048': { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048 },
  'RSA 3072': { name: 'RSASSA-PKCS1-v1_5', modulusLength: 3072 },
  'RSA 4096': { name: 'RSASSA-PKCS1-v1_5', modulusLength: 4096 },
  'ECDSA P-256': { name: 'ECDSA', namedCurve: 'P-256' },
  'ECDSA P-384': { name: 'ECDSA', namedCurve: 'P-384' },
  'ECDSA P-521': { name: 'ECDSA', namedCurve: 'P-521' },
};

export async function generateKeyPair(type, comment = '') {
  const spec = KEY_TYPES[type];
  if (!spec) throw new Error(`Unknown key type ${type}.`);
  const algo = spec.modulusLength ? { ...spec, publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256' } : spec;
  let pair;
  try {
    pair = await subtle.generateKey(algo, true, ['sign', 'verify']);
  } catch (err) {
    if (type === 'Ed25519') throw new Error('This browser does not support Ed25519 in Web Crypto. Update Chrome or choose RSA/ECDSA.');
    throw err;
  }
  const [spki, pkcs8, pubJwk, privJwk] = await Promise.all([
    subtle.exportKey('spki', pair.publicKey),
    subtle.exportKey('pkcs8', pair.privateKey),
    subtle.exportKey('jwk', pair.publicKey),
    subtle.exportKey('jwk', pair.privateKey),
  ]);
  delete pubJwk.key_ops; delete pubJwk.ext; delete privJwk.key_ops; delete privJwk.ext;
  if (spec.modulusLength) { delete pubJwk.alg; delete privJwk.alg; }
  return {
    type,
    publicPem: pem('PUBLIC KEY', spki),
    privatePem: pem('PRIVATE KEY', pkcs8),
    publicJwk: pubJwk,
    privateJwk: privJwk,
    sshPublic: sshPublicKey(pubJwk, comment),
    sshPrivate: sshPrivateKey(privJwk, pubJwk, comment),
    fingerprint: await sshFingerprint(pubJwk),
  };
}

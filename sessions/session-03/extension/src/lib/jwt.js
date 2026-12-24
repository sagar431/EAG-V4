// JWT decoding, verification and signing with Web Crypto.
import { utf8Encode, utf8Decode } from './text.js';
import { bytesToBase64, base64ToBytes } from './encoding.js';
import { pemToDer } from './crypto.js';

const subtle = globalThis.crypto.subtle;
const b64url = (bytes) => bytesToBase64(bytes, { urlSafe: true, padding: false });
const b64urlJson = (obj) => b64url(utf8Encode(JSON.stringify(obj)));

export const JWT_ALGORITHMS = ['HS256', 'HS384', 'HS512', 'RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'ES512', 'EdDSA'];

const CLAIM_NAMES = {
  iss: 'Issuer', sub: 'Subject', aud: 'Audience', exp: 'Expires at', nbf: 'Not valid before',
  iat: 'Issued at', jti: 'JWT ID', azp: 'Authorized party', scope: 'Scope', nonce: 'Nonce',
  auth_time: 'Authentication time', name: 'Full name', email: 'Email', roles: 'Roles',
  alg: 'Algorithm', typ: 'Type', kid: 'Key ID', cty: 'Content type',
};
export const claimName = (k) => CLAIM_NAMES[k] ?? '';

export function decodeJwt(token) {
  const t = token.trim().replace(/^Bearer\s+/i, '');
  const parts = t.split('.');
  if (parts.length === 5) throw new Error('This looks like an encrypted JWE (5 parts). Only signed JWS tokens can be decoded here.');
  if (parts.length !== 3) throw new Error(`A JWT has 3 dot-separated parts; this input has ${parts.length}.`);
  const decodePart = (p, label) => {
    try {
      return JSON.parse(utf8Decode(base64ToBytes(p)));
    } catch {
      throw new Error(`The ${label} is not valid Base64URL-encoded JSON.`);
    }
  };
  const header = decodePart(parts[0], 'header');
  const payload = decodePart(parts[1], 'payload');
  return { header, payload, signature: parts[2], signingInput: `${parts[0]}.${parts[1]}`, parts };
}

/** Human-readable timing checks for exp, nbf and iat. */
export function timingStatus(payload, now = Date.now() / 1000) {
  const out = [];
  const fmt = (s) => new Date(s * 1000).toISOString();
  if (typeof payload.exp === 'number') {
    out.push(payload.exp < now
      ? { claim: 'exp', ok: false, text: `Expired ${relative(now - payload.exp)} ago (${fmt(payload.exp)})` }
      : { claim: 'exp', ok: true, text: `Expires in ${relative(payload.exp - now)} (${fmt(payload.exp)})` });
  }
  if (typeof payload.nbf === 'number') {
    out.push(payload.nbf > now
      ? { claim: 'nbf', ok: false, text: `Not valid for another ${relative(payload.nbf - now)} (${fmt(payload.nbf)})` }
      : { claim: 'nbf', ok: true, text: `Valid since ${fmt(payload.nbf)}` });
  }
  if (typeof payload.iat === 'number') {
    out.push({ claim: 'iat', ok: payload.iat <= now + 60, text: `Issued ${payload.iat <= now ? `${relative(now - payload.iat)} ago` : `in the future (${relative(payload.iat - now)})`} (${fmt(payload.iat)})` });
  }
  return out;
}

export function relative(seconds) {
  const s = Math.abs(Math.round(seconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

function algoParams(alg) {
  const bits = alg.slice(2);
  const hash = `SHA-${bits}`;
  if (alg.startsWith('HS')) return { kind: 'hmac', import: { name: 'HMAC', hash }, sign: { name: 'HMAC' } };
  if (alg.startsWith('RS')) return { kind: 'asym', import: { name: 'RSASSA-PKCS1-v1_5', hash }, sign: { name: 'RSASSA-PKCS1-v1_5' } };
  if (alg.startsWith('PS')) return { kind: 'asym', import: { name: 'RSA-PSS', hash }, sign: { name: 'RSA-PSS', saltLength: Number(bits) / 8 } };
  if (alg.startsWith('ES')) {
    const curve = { 256: 'P-256', 384: 'P-384', 512: 'P-521' }[bits];
    return { kind: 'asym', import: { name: 'ECDSA', namedCurve: curve }, sign: { name: 'ECDSA', hash } };
  }
  if (alg === 'EdDSA') return { kind: 'asym', import: { name: 'Ed25519' }, sign: { name: 'Ed25519' } };
  throw new Error(`Unsupported algorithm "${alg}".`);
}

function secretBytes(secret, encoding) {
  if (encoding === 'base64') return base64ToBytes(secret);
  return utf8Encode(secret);
}

async function importAsymmetric(keyText, params, usage) {
  const text = keyText.trim();
  if (text.startsWith('{')) {
    const jwk = JSON.parse(text);
    delete jwk.alg; delete jwk.key_ops; delete jwk.use;
    return subtle.importKey('jwk', jwk, params.import, false, [usage]);
  }
  const { label, der } = pemToDer(text);
  if (usage === 'sign') {
    if (label !== 'PRIVATE KEY') throw new Error(`Expected a PKCS#8 "PRIVATE KEY" PEM, got "${label}". Convert with: openssl pkcs8 -topk8 -nocrypt`);
    return subtle.importKey('pkcs8', der, params.import, false, ['sign']);
  }
  if (label === 'PUBLIC KEY') return subtle.importKey('spki', der, params.import, false, ['verify']);
  throw new Error(`Expected a "PUBLIC KEY" PEM (SPKI) to verify, got "${label}".`);
}

export async function signJwt({ header = {}, payload, alg = 'HS256', secret = '', secretEncoding = 'utf8', privateKey = '' }) {
  const params = algoParams(alg);
  const h = { alg, typ: 'JWT', ...header, alg };
  const input = `${b64urlJson(h)}.${b64urlJson(payload)}`;
  let key;
  if (params.kind === 'hmac') {
    const k = secretBytes(secret, secretEncoding);
    if (!k.length) throw new Error('Enter a secret to sign with HMAC.');
    key = await subtle.importKey('raw', k, params.import, false, ['sign']);
  } else {
    if (!privateKey.trim()) throw new Error('Paste a private key (PKCS#8 PEM or JWK) to sign.');
    key = await importAsymmetric(privateKey, params, 'sign');
  }
  const sig = new Uint8Array(await subtle.sign(params.sign, key, utf8Encode(input)));
  return `${input}.${b64url(sig)}`;
}

export async function verifyJwt(token, { secret = '', secretEncoding = 'utf8', publicKey = '' } = {}) {
  const { header, signingInput, signature } = decodeJwt(token);
  const alg = header.alg;
  if (!alg || alg === 'none') return { valid: false, reason: 'The token uses "alg: none" and has no signature to verify.' };
  const params = algoParams(alg);
  let key;
  if (params.kind === 'hmac') {
    const k = secretBytes(secret, secretEncoding);
    if (!k.length) return { valid: null, reason: 'Enter the secret to verify the signature.' };
    key = await subtle.importKey('raw', k, params.import, false, ['verify']);
  } else {
    if (!publicKey.trim()) return { valid: null, reason: 'Paste the public key (SPKI PEM or JWK) to verify.' };
    key = await importAsymmetric(publicKey, params, 'verify');
  }
  const ok = await subtle.verify(params.sign, key, base64ToBytes(signature), utf8Encode(signingInput));
  return { valid: ok, reason: ok ? `Signature verified with ${alg}.` : `Invalid signature for ${alg}.` };
}

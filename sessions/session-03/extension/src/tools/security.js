// Hashing, JWT, identifiers, secrets, TOTP and key generation.
import { h, debounce, copyText, download, readFileAsBytes, formatBytes } from '../ui/dom.js';
import { inputPane, output, errorBox, options, input, button, select, notice, kvTable, field, textarea, segmented, checkbox, fileDrop, copyChips, dataTable } from '../ui/components.js';
import * as C from '../lib/crypto.js';
import * as JWT from '../lib/jwt.js';
import { base32EncodeBytes } from '../lib/text.js';
import { jsonTree } from '../ui/jsontree.js';

const DEMO_SECRET = 'devkit-demo-secret';
const demoToken = () => JWT.signJwt({ payload: { sub: 'user_42', name: 'Ana Silva', roles: ['admin', 'billing'], iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 }, alg: 'HS256', secret: DEMO_SECRET });

function qrSvg(text, cell = 4) {
  if (typeof globalThis.qrcode !== 'function') return null;
  const qr = globalThis.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const margin = 4;
  const size = (n + margin * 2) * cell;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'QR code');
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${(c + margin) * cell} ${(r + margin) * cell}h${cell}v${cell}h-${cell}z`;
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', size); bg.setAttribute('height', size); bg.setAttribute('fill', '#fff');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', d); p.setAttribute('fill', '#000');
  svg.append(bg, p);
  return svg;
}

function keyTool(id, name, description, types, defaultType, sshFocus) {
  return {
    id, name, category: 'Security', tags: [], description, keywords: 'key pair generate rsa ed25519 ecdsa pem jwk openssh ssh',
    render(root) {
      const err = errorBox();
      const out = h('div');
      const type = select(types, { value: defaultType, label: 'Key type' });
      const comment = input({ value: sshFocus ? 'you@example.com' : '', placeholder: 'Comment (e.g. email)', label: 'Comment' });
      const gen = async () => {
        out.replaceChildren(notice('Generating…'));
        try {
          const k = await C.generateKeyPair(type.value, comment.value.trim());
          err.clear();
          const base = sshFocus ? (type.value === 'Ed25519' ? 'id_ed25519' : type.value.startsWith('RSA') ? 'id_rsa' : 'id_ecdsa') : 'key';
          const block = (label, text, filename) => {
            const o = output({ rows: Math.min(14, text.split('\n').length + 1), label, filename });
            o.set(text);
            return o;
          };
          const items = sshFocus
            ? [block('Public key (~/.ssh/' + base + '.pub)', k.sshPublic, `${base}.pub`), block('Private key (OpenSSH, unencrypted)', k.sshPrivate, base), kvTable([['Fingerprint', k.fingerprint]])]
            : [block('Public key (SPKI PEM)', k.publicPem, 'public.pem'), block('Private key (PKCS#8 PEM)', k.privatePem, 'private.pem'),
              block('Public JWK', JSON.stringify(k.publicJwk, null, 2), 'public.jwk.json'), block('Private JWK', JSON.stringify(k.privateJwk, null, 2), 'private.jwk.json'),
              block('OpenSSH public key', k.sshPublic, 'key.pub'), kvTable([['SSH fingerprint', k.fingerprint]])];
          out.replaceChildren(
            notice('Keys are generated locally with Web Crypto and never leave this browser. The private key is unencrypted; protect it, or add a passphrase with: ssh-keygen -p -f ' + (sshFocus ? `~/.ssh/${base}` : 'private.pem'), 'warn'),
            ...items,
            sshFocus ? h('details', h('summary', 'How to use this key'), h('ol.steps',
              h('li', `Save the private key as ~/.ssh/${base} and run: chmod 600 ~/.ssh/${base}`),
              h('li', `Save the public key as ~/.ssh/${base}.pub`),
              h('li', 'Add the public key to GitHub: Settings → SSH and GPG keys → New SSH key.'),
              h('li', 'Test with: ssh -T git@github.com'))) : null,
          );
        } catch (e) { out.replaceChildren(); err.show(e.message); }
      };
      root.append(options(type, sshFocus ? comment : null, button('Generate', gen, { kind: 'primary', iconName: 'refresh' })), err, out);
      gen();
    },
  };
}

export default [
  {
    id: 'hash-generator', name: 'Hash Generator', category: 'Security', tags: [], description: 'SHA-1, SHA-256, SHA-384, SHA-512 and HMAC', keywords: 'hash sha256 sha1 sha512 hmac digest checksum',
    render(root, ctx) {
      const out = h('div');
      const fmt = select([['hex', 'hex'], ['HEX', 'HEX'], ['base64', 'Base64'], ['base64url', 'Base64URL']], { onchange: () => run(), label: 'Encoding' });
      const useHmac = checkbox('HMAC', { onchange: () => { key.hidden = !useHmac.input.checked; run(); } });
      const key = input({ placeholder: 'HMAC secret key', oninput: debounce(() => run(), 120), label: 'HMAC key' });
      key.hidden = true;
      const compare = input({ placeholder: 'Paste a hash to compare (optional)', mono: true, oninput: debounce(() => run(), 120), label: 'Compare' });
      compare.classList.add('wide');
      const pane = inputPane({ label: 'Text', value: ctx.input ?? 'The quick brown fox jumps over the lazy dog', rows: 5, oninput: debounce(run, 120) });
      async function run() {
        const text = pane.get();
        const rows = [];
        for (const alg of C.HASH_ALGORITHMS) {
          try {
            const bytes = useHmac.input.checked ? (key.value ? await C.hmac(alg, key.value, text) : null) : await C.digest(alg, text);
            rows.push([`${useHmac.input.checked ? 'HMAC-' : ''}${alg}`, bytes ? C.encodeDigest(bytes, fmt.value) : '(enter a key)']);
          } catch (e) { rows.push([alg, e.message]); }
        }
        const cmp = compare.value.trim();
        const match = cmp ? rows.find(([, v]) => C.digestsEqual(v, cmp)) : null;
        out.replaceChildren(kvTable(rows), cmp ? h(`div.status.${match ? 'ok' : 'bad'}`, match ? `✓ Matches ${match[0]}` : '✗ No algorithm produced this hash') : null,
          notice('MD5 is intentionally not offered because it is broken for security uses. SHA-1 is shown for legacy checksums only.'));
      }
      root.append(pane, options(fmt, useHmac, key), field('Compare', compare), out);
      run();
    },
  },
  {
    id: 'jwt-decoder', name: 'JWT Decoder', category: 'Security', tags: [], featured: true, description: 'Decode header and claims, verify HMAC signatures', keywords: 'jwt decode token bearer claims verify signature jws',
    render(root, ctx) {
      const err = errorBox();
      const out = h('div');
      const verifyOut = h('div');
      const secret = input({ placeholder: 'HMAC secret, or paste a public key below', oninput: debounce(() => verify(), 150), label: 'Secret' });
      secret.classList.add('wide');
      const enc = select([['utf8', 'UTF-8 secret'], ['base64', 'Base64 secret']], { onchange: () => verify(), label: 'Secret encoding' });
      const pub = textarea({ rows: 4, placeholder: '-----BEGIN PUBLIC KEY----- … or a JWK, for RS/PS/ES/EdDSA tokens', oninput: debounce(() => verify(), 200), label: 'Public key' });
      const pane = inputPane({ label: 'Token', value: ctx.input ?? '', rows: 4, oninput: debounce(run, 120), allowFile: false });
      let decoded;
      function claimsTable(obj) {
        return dataTable([{ key: 'k', label: 'Claim' }, { key: 'v', label: 'Value' }, { key: 'd', label: 'Meaning' }], Object.entries(obj).map(([k, v]) => ({
          k, v: typeof v === 'number' && ['exp', 'iat', 'nbf', 'auth_time'].includes(k) ? `${v} (${new Date(v * 1000).toISOString()})` : typeof v === 'object' ? JSON.stringify(v) : String(v), d: JWT.claimName(k),
        })));
      }
      function run() {
        const t = pane.get().trim();
        if (!t) { out.replaceChildren(); err.clear(); verifyOut.replaceChildren(); decoded = null; return; }
        try {
          decoded = JWT.decodeJwt(t);
          err.clear();
          const timing = JWT.timingStatus(decoded.payload);
          out.replaceChildren(
            h('div.jwt-colored.mono', h('span.jwt-h', decoded.parts[0]), '.', h('span.jwt-p', decoded.parts[1]), '.', h('span.jwt-s', decoded.parts[2])),
            ...timing.map((x) => h(`div.status.${x.ok ? 'ok' : 'bad'}`, `${x.ok ? '✓' : '✗'} ${x.text}`)),
            h('h3', 'Header'), claimsTable(decoded.header),
            h('h3', 'Payload'), claimsTable(decoded.payload),
            h('details', h('summary', 'Raw JSON'), (() => { const o = output({ rows: 10, label: 'Header + payload', filename: 'jwt.json' }); o.set(JSON.stringify({ header: decoded.header, payload: decoded.payload }, null, 2)); return o; })()),
            options(button('Edit & re-sign in JWT Generator', () => ctx.open('jwt-generator', { header: decoded.header, payload: decoded.payload }), { kind: 'ghost' })),
          );
          verify();
        } catch (e) { err.show(e.message); out.replaceChildren(); verifyOut.replaceChildren(); decoded = null; }
      }
      async function verify() {
        if (!decoded) return;
        try {
          const r = await JWT.verifyJwt(pane.get(), { secret: secret.value, secretEncoding: enc.value, publicKey: pub.value });
          verifyOut.replaceChildren(h(`div.status.${r.valid === true ? 'ok' : r.valid === false ? 'bad' : ''}`, `${r.valid === true ? '✓ ' : r.valid === false ? '✗ ' : ''}${r.reason}`));
        } catch (e) { verifyOut.replaceChildren(h('div.status.bad', `✗ ${e.message}`)); }
      }
      const sample = async () => { secret.value = DEMO_SECRET; pane.set(await demoToken()); };
      root.append(pane, options(button('Sample token', sample, { kind: 'ghost' })), err, out, h('h3', 'Verify signature'), options(secret, enc), pub, verifyOut, notice('Decoding happens locally. Never paste production tokens into websites you do not trust.'));
      if (ctx.input) run(); else sample();
    },
  },
  {
    id: 'jwt-generator', name: 'JWT Generator / Signer', category: 'Security', tags: [], description: 'Sign JWTs with HS256, RS256, PS256, ES256 or EdDSA', keywords: 'jwt sign generate create token hs256 rs256',
    render(root, ctx) {
      const err = errorBox();
      const out = output({ rows: 4, label: 'Signed JWT' });
      const alg = select(JWT.JWT_ALGORITHMS, { value: 'HS256', onchange: () => { sync(); run(); }, label: 'Algorithm' });
      const now = Math.floor(Date.now() / 1000);
      const header = textarea({ rows: 3, value: JSON.stringify(ctx.header ? (({ alg: _a, ...rest }) => rest)(ctx.header) : { typ: 'JWT' }, null, 2), oninput: debounce(() => run(), 200), label: 'Header' });
      const payload = textarea({ rows: 8, value: JSON.stringify(ctx.payload ?? { sub: 'user_42', name: 'Ana Silva', roles: ['admin'], iat: now, exp: now + 3600 }, null, 2), oninput: debounce(() => run(), 200), label: 'Payload' });
      const secret = input({ value: 'change-me-to-a-long-random-secret', oninput: debounce(() => run(), 150), label: 'Secret' });
      secret.classList.add('wide');
      const privateKey = textarea({ rows: 5, placeholder: '-----BEGIN PRIVATE KEY----- (PKCS#8) or a private JWK', oninput: debounce(() => run(), 200), label: 'Private key' });
      const keyHelp = h('div');
      const secretRow = field('Secret', secret);
      const keyRow = field('Private key', privateKey);
      const sync = () => {
        const hmacAlg = alg.value.startsWith('HS');
        secretRow.hidden = !hmacAlg;
        keyRow.hidden = hmacAlg;
        keyHelp.replaceChildren(hmacAlg ? '' : button('Generate a matching key pair', async () => {
          const type = alg.value.startsWith('ES') ? { ES256: 'ECDSA P-256', ES384: 'ECDSA P-384', ES512: 'ECDSA P-521' }[alg.value] : alg.value === 'EdDSA' ? 'Ed25519' : 'RSA 2048';
          const k = await C.generateKeyPair(type);
          privateKey.value = k.privatePem;
          const pubOut = output({ rows: 6, label: 'Matching public key (use this to verify)', filename: 'public.pem' });
          pubOut.set(k.publicPem);
          keyHelp.replaceChildren(pubOut);
          run();
        }, { kind: 'ghost' }));
      };
      async function run() {
        try {
          let hdr;
          let pl;
          try { hdr = JSON.parse(header.value || '{}'); } catch { throw new Error('The header is not valid JSON.'); }
          try { pl = JSON.parse(payload.value); } catch { throw new Error('The payload is not valid JSON.'); }
          out.set(await JWT.signJwt({ header: hdr, payload: pl, alg: alg.value, secret: secret.value, privateKey: privateKey.value }));
          err.clear();
        } catch (e) { out.set(''); err.show(e.message); }
      }
      const claimBtns = [['iat = now', () => ({ iat: Math.floor(Date.now() / 1000) })], ['exp +1h', () => ({ exp: Math.floor(Date.now() / 1000) + 3600 })], ['exp +1d', () => ({ exp: Math.floor(Date.now() / 1000) + 86400 })], ['jti', () => ({ jti: C.uuidV4() })]];
      root.append(options(alg, ...claimBtns.map(([l, f]) => button(l, () => { try { payload.value = JSON.stringify({ ...JSON.parse(payload.value), ...f() }, null, 2); run(); } catch { err.show('Fix the payload JSON first.'); } }, { kind: 'ghost' }))),
        h('div.split', field('Header', header), field('Payload', payload)), secretRow, keyRow, keyHelp, err, out,
        options(button('Decode', () => ctx.open('jwt-decoder', { input: out.get() }), { kind: 'ghost' })));
      sync();
      run();
    },
  },
  {
    id: 'uuid-generator', name: 'UUID Generator', category: 'Generators', tags: [], popular: true, description: 'Generate UUID v4 and time-ordered v7 IDs', keywords: 'uuid guid generate v4 v7 random',
    render(root) {
      const out = output({ rows: 10, label: 'UUIDs', filename: 'uuids.txt' });
      const ver = segmented([['v4', 'v4 (random)'], ['v7', 'v7 (time-ordered)']], { value: 'v4', onchange: () => gen() });
      const count = input({ type: 'number', value: '5', min: 1, max: 10000, oninput: debounce(() => gen(), 150), label: 'Count' });
      count.classList.add('narrow');
      const upper = checkbox('Uppercase', { onchange: () => gen() });
      const hyph = checkbox('Hyphens', { checked: true, onchange: () => gen() });
      const braces = checkbox('{Braces}', { onchange: () => gen() });
      const inspect = input({ placeholder: 'Paste a UUID to inspect its version and timestamp', mono: true, oninput: debounce(() => insp(), 120), label: 'Inspect UUID' });
      inspect.classList.add('wide');
      const inspOut = h('div');
      function gen() {
        const n = Math.min(10000, Math.max(1, Number(count.value) || 1));
        const ids = Array.from({ length: n }, () => {
          let id = ver.value === 'v7' ? C.uuidV7() : C.uuidV4();
          if (!hyph.input.checked) id = id.replace(/-/g, '');
          if (upper.input.checked) id = id.toUpperCase();
          return braces.input.checked ? `{${id}}` : id;
        });
        out.set(ids.join('\n'), `${n} generated`);
      }
      function insp() {
        if (!inspect.value.trim()) { inspOut.replaceChildren(); return; }
        try { const i = C.parseUuid(inspect.value); inspOut.replaceChildren(kvTable([['Canonical', i.canonical], ['Version', i.version], ['Variant', i.variant], ['Timestamp', i.timestamp], ['Note', i.note]])); } catch (e) { inspOut.replaceChildren(notice(e.message, 'warn')); }
      }
      root.append(options(ver, h('label.inline', h('span', 'Count'), count), upper, hyph, braces, button('Generate', gen, { kind: 'primary', iconName: 'refresh' })), out, h('h3', 'Inspect'), inspect, inspOut);
      gen();
    },
  },
  {
    id: 'nanoid-generator', name: 'Nano ID Generator', category: 'Generators', tags: [], description: 'Short, URL-safe random IDs with custom alphabets', keywords: 'nanoid short id random url safe',
    render(root) {
      const out = output({ rows: 8, label: 'IDs', filename: 'ids.txt' });
      const alpha = select([...Object.keys(C.ALPHABETS), 'Custom'], { onchange: () => { custom.hidden = alpha.value !== 'Custom'; gen(); }, label: 'Alphabet' });
      const custom = input({ value: 'abcdef123456', mono: true, oninput: debounce(() => gen(), 150), label: 'Custom alphabet' });
      custom.hidden = true;
      const size = input({ type: 'number', value: '21', min: 2, max: 256, oninput: debounce(() => gen(), 150), label: 'Length' });
      const count = input({ type: 'number', value: '10', min: 1, max: 5000, oninput: debounce(() => gen(), 150), label: 'Count' });
      const prefix = input({ placeholder: 'Prefix e.g. inv_', oninput: debounce(() => gen(), 150), label: 'Prefix' });
      size.classList.add('narrow'); count.classList.add('narrow');
      const info = h('div');
      function gen() {
        try {
          const a = alpha.value === 'Custom' ? custom.value : C.ALPHABETS[alpha.value];
          const n = Number(size.value) || 21;
          out.set(Array.from({ length: Math.min(5000, Number(count.value) || 1) }, () => prefix.value + C.randomFromAlphabet(a, n)).join('\n'));
          const c = C.collisionYears([...new Set(a)].length, n);
          info.replaceChildren(notice(`${c.bits.toFixed(0)} bits of entropy. At 1,000 IDs per second, a 1% collision chance takes about ${c.years > 1e9 ? `${(c.years / 1e9).toFixed(1)} billion` : c.years > 1e6 ? `${(c.years / 1e6).toFixed(1)} million` : Math.round(c.years).toLocaleString()} years.`));
        } catch (e) { out.set(''); info.replaceChildren(notice(e.message, 'warn')); }
      }
      root.append(options(alpha, custom, h('label.inline', h('span', 'Length'), size), h('label.inline', h('span', 'Count'), count), prefix, button('Generate', gen, { kind: 'primary', iconName: 'refresh' })), out, info);
      gen();
    },
  },
  {
    id: 'random-string', name: 'Random String Generator', category: 'Generators', tags: [], description: 'Random strings from any character set', keywords: 'random string password generator characters',
    render(root) {
      const out = output({ rows: 8, label: 'Strings', filename: 'random.txt' });
      const err = errorBox();
      const len = input({ type: 'number', value: '24', min: 1, max: 4096, oninput: debounce(() => gen(), 120), label: 'Length' });
      const count = input({ type: 'number', value: '5', min: 1, max: 1000, oninput: debounce(() => gen(), 120), label: 'Count' });
      len.classList.add('narrow'); count.classList.add('narrow');
      const sets = { lower: checkbox('a–z', { checked: true, onchange: () => gen() }), upper: checkbox('A–Z', { checked: true, onchange: () => gen() }), digits: checkbox('0–9', { checked: true, onchange: () => gen() }), symbols: checkbox('!@#…', { onchange: () => gen() }), similar: checkbox('Exclude look-alikes (Il1O0o)', { onchange: () => gen() }) };
      const custom = input({ placeholder: 'Or a custom character set', mono: true, oninput: debounce(() => gen(), 120), label: 'Custom characters' });
      function gen() {
        try {
          const opts = { length: Number(len.value) || 16, lower: sets.lower.input.checked, upper: sets.upper.input.checked, digits: sets.digits.input.checked, symbols: sets.symbols.input.checked, excludeSimilar: sets.similar.input.checked, custom: custom.value };
          out.set(Array.from({ length: Math.min(1000, Number(count.value) || 1) }, () => C.randomString(opts)).join('\n'));
          err.clear();
        } catch (e) { out.set(''); err.show(e.message); }
      }
      root.append(options(h('label.inline', h('span', 'Length'), len), h('label.inline', h('span', 'Count'), count), ...Object.values(sets)), custom, options(button('Generate', gen, { kind: 'primary', iconName: 'refresh' })), err, out, notice('Uses crypto.getRandomValues with rejection sampling, so every character is equally likely.'));
      gen();
    },
  },
  {
    id: 'secret-key-generator', name: 'Secret Key Generator', category: 'Security', tags: [], description: '256-bit keys as hex, Base64 or Base64URL', keywords: 'secret key generate api key jwt secret random 256 bit',
    render(root) {
      const out = h('div');
      const bits = select([['128', '128-bit'], ['192', '192-bit'], ['256', '256-bit'], ['384', '384-bit'], ['512', '512-bit']], { value: '256', onchange: () => gen(), label: 'Size' });
      function gen() {
        const b = Number(bits.value);
        out.replaceChildren(kvTable([['Hex', C.secretKey(b, 'hex')], ['Base64', C.secretKey(b, 'base64')], ['Base64URL', C.secretKey(b, 'base64url')]]),
          h('details', h('summary', 'Snippets'), dataTable(['Where', 'Example'], [['.env', `SECRET_KEY=${C.secretKey(b, 'base64url')}`], ['OpenSSL', `openssl rand -base64 ${b / 8}`], ['Node.js', `require('crypto').randomBytes(${b / 8}).toString('hex')`], ['Python', `import secrets; secrets.token_urlsafe(${b / 8})`]].map(([w, e]) => ({ Where: w, Example: e })))));
      }
      root.append(options(bits, button('Regenerate', gen, { kind: 'primary', iconName: 'refresh' })), out, notice('Each value is an independent random key. Store secrets in a vault or environment variable, never in source code.'));
      gen();
    },
  },
  {
    id: 'file-hash', name: 'File Hash / Checksum', category: 'Files', tags: [], description: 'SHA-256, SHA-384, SHA-512 and SHA-1 of any file, verify downloads', keywords: 'file hash checksum sha256 verify download integrity',
    render(root) {
      const out = h('div');
      const expected = input({ placeholder: 'Expected checksum (optional)', mono: true, oninput: debounce(() => cmp(), 100), label: 'Expected checksum' });
      expected.classList.add('wide');
      let rows = [];
      const cmp = () => {
        const v = expected.value.trim().replace(/^sha\d+[:-]/i, '');
        out.querySelector('.cmp')?.remove();
        if (!v || !rows.length) return;
        const m = rows.find(([, hex, b64]) => C.digestsEqual(hex, v) || b64 === v);
        out.append(h(`div.cmp.status.${m ? 'ok' : 'bad'}`, m ? `✓ Checksum matches (${m[0]})` : '✗ Checksum does not match. Do not trust this file.'));
      };
      root.append(fileDrop({ label: 'Drop a file to hash it locally (never uploaded)', onfiles: async ([file]) => {
        out.replaceChildren(notice(`Hashing ${file.name} (${formatBytes(file.size)})…`));
        const bytes = await readFileAsBytes(file);
        rows = [];
        for (const alg of ['SHA-256', 'SHA-384', 'SHA-512', 'SHA-1']) { const d = await C.digest(alg, bytes); rows.push([alg, C.encodeDigest(d, 'hex'), C.encodeDigest(d, 'base64')]); }
        out.replaceChildren(kvTable([['File', file.name], ['Size', `${formatBytes(file.size)} (${file.size.toLocaleString()} bytes)`], ['Type', file.type || 'unknown']], { copyable: false }), kvTable(rows.map(([a, hx]) => [a, hx])),
          kvTable([['SRI (sha384)', `sha384-${rows[1][2]}`]]));
        cmp();
      } }), field('Verify against', expected), out);
    },
  },
  {
    id: 'totp-generator', name: '2FA Code Generator (TOTP)', category: 'Security', tags: [], description: 'Live authenticator codes from a secret or otpauth:// link, plus setup QR codes', keywords: 'totp 2fa otp authenticator google authenticator code qr',
    render(root) {
      const err = errorBox();
      const codeEl = h('div.totp-code.mono', '------');
      const bar = h('div.totp-bar', h('div'));
      const nextEl = h('div.hint');
      const qr = h('div.qr');
      const secret = input({ value: base32EncodeBytes(C.randomBytes(20), { padding: false }), mono: true, placeholder: 'Base32 secret or otpauth:// URI', oninput: debounce(() => parse(), 150), label: 'Secret' });
      secret.classList.add('wide');
      const issuer = input({ value: 'DevKit', placeholder: 'Issuer', oninput: debounce(() => parse(), 150), label: 'Issuer' });
      const label = input({ value: 'you@example.com', placeholder: 'Account', oninput: debounce(() => parse(), 150), label: 'Account' });
      const algorithm = select(['SHA1', 'SHA256', 'SHA512'], { onchange: () => parse(), label: 'Algorithm' });
      const digits = select(['6', '7', '8'], { onchange: () => parse(), label: 'Digits' });
      const period = select(['30', '60'], { onchange: () => parse(), label: 'Period' });
      const uriOut = output({ rows: 2, label: 'otpauth:// URI' });
      let cfg = null;
      function parse() {
        try {
          let s = secret.value.trim();
          if (s.startsWith('otpauth://')) {
            const p = C.parseOtpauth(s);
            s = p.secret; issuer.value = p.issuer; label.value = p.label.replace(/^[^:]*:/, ''); algorithm.value = p.algorithm; digits.value = String(p.digits); period.value = String(p.period);
            secret.value = s;
          }
          cfg = { secret: s.replace(/\s/g, '').toUpperCase(), algorithm: algorithm.value, digits: Number(digits.value), period: Number(period.value) };
          const uri = C.buildOtpauth({ ...cfg, label: label.value, issuer: issuer.value });
          uriOut.set(uri);
          qr.replaceChildren(qrSvg(uri) ?? notice('QR library unavailable.'));
          err.clear();
          tick(true);
        } catch (e) { cfg = null; err.show(e.message); }
      }
      async function tick(once) {
        if (!root.isConnected) return;
        if (cfg) {
          try {
            const r = await C.totp(cfg.secret, cfg);
            const nxt = await C.totp(cfg.secret, { ...cfg, time: Date.now() + cfg.period * 1000 });
            codeEl.textContent = r.code.replace(/(\d{3})(?=\d)/g, '$1 ');
            bar.firstChild.style.width = `${(r.remaining / cfg.period) * 100}%`;
            bar.classList.toggle('low', r.remaining <= 5);
            nextEl.textContent = `Refreshes in ${r.remaining}s · next: ${nxt.code}`;
          } catch (e) { err.show(e.message); cfg = null; }
        }
        if (!once) setTimeout(tick, 1000);
      }
      root.append(field('Secret (Base32) or otpauth:// link', secret), options(button('New random secret', () => { secret.value = base32EncodeBytes(C.randomBytes(20), { padding: false }); parse(); }, { kind: 'ghost', iconName: 'refresh' })),
        h('div.form-grid', field('Issuer', issuer), field('Account', label), field('Algorithm', algorithm), field('Digits', digits), field('Period (s)', period)), err,
        h('div.totp', h('button.plain', { type: 'button', title: 'Copy code', onclick: () => copyText(codeEl.textContent.replace(/\s/g, '')) }, codeEl), bar, nextEl),
        h('h3', 'Setup QR code'), qr, uriOut,
        notice('Codes are computed locally. Treat 2FA secrets like passwords: anyone with the secret can generate your codes.', 'warn'));
      parse();
      tick();
    },
  },
  keyTool('key-pair-generator', 'Key Pair Generator', 'Ed25519, RSA and ECDSA keys as OpenSSH, PEM and JWK', Object.keys(C.KEY_TYPES), 'Ed25519', false),
  keyTool('ssh-key-generator', 'SSH Key Generator', 'id_ed25519 / id_rsa key pairs ready for ~/.ssh and GitHub', ['Ed25519', 'RSA 3072', 'RSA 4096', 'ECDSA P-256'], 'Ed25519', true),
  keyTool('rsa-key-generator', 'RSA Key Generator', '2048–4096-bit RSA keys in PEM (SPKI / PKCS#8)', ['RSA 2048', 'RSA 3072', 'RSA 4096'], 'RSA 2048', false),
];

export { jsonTree, download };

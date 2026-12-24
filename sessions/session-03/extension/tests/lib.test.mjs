import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as T from '../src/lib/text.js';
import * as E from '../src/lib/encoding.js';
import * as J from '../src/lib/json.js';
import * as D from '../src/lib/diff.js';
import * as R from '../src/lib/regex.js';
import * as C from '../src/lib/crypto.js';
import * as JWT from '../src/lib/jwt.js';
import * as W from '../src/lib/web.js';
import * as H from '../src/lib/http.js';
import * as M from '../src/lib/markup.js';
import * as DA from '../src/lib/data.js';
import * as DV from '../src/lib/dev.js';
import * as N from '../src/lib/network.js';
import * as DS from '../src/lib/design.js';
import * as TM from '../src/lib/time.js';
import * as REF from '../src/lib/reference.js';

test('case conversions', () => {
  assert.equal(T.toCamel('Hello world-foo_bar'), 'helloWorldFooBar');
  assert.equal(T.toPascal('XMLHttpRequest parser'), 'XmlHttpRequestParser');
  assert.equal(T.toSnake('userIDValue'), 'user_id_value');
  assert.equal(T.toKebab('Hello World'), 'hello-world');
  assert.equal(T.toConstant('maxRetryCount'), 'MAX_RETRY_COUNT');
  assert.equal(T.toDot('Foo Bar'), 'foo.bar');
  assert.equal(T.toPath('Foo Bar'), 'foo/bar');
  assert.equal(T.toTitle('the lord of the rings'), 'The Lord of the Rings');
  assert.equal(T.toSentence('HELLO WORLD. this is i.'), 'Hello world. This is I.');
  assert.equal(T.slugify('Crème Brûlée & Café!'), 'creme-brulee-and-cafe');
});

test('byte encodings round-trip', () => {
  const s = 'Hi ₹ 😀';
  assert.equal(T.fromHex(T.toHex(s)), s);
  assert.equal(T.toHex('AB'), '41 42');
  assert.equal(T.fromBinary(T.toBinary(s)), s);
  assert.equal(T.fromDecimalBytes(T.toDecimalBytes(s)), s);
  assert.equal(T.fromOctalBytes(T.toOctalBytes(s)), s);
  assert.throws(() => T.fromHex('abc'), /even number/);
  assert.equal(T.base32Encode('foobar'), 'MZXW6YTBOI======');
  assert.equal(T.base32Decode('MZXW6YTBOI======'), 'foobar');
  assert.equal(T.rot13('Hello'), 'Uryyb');
  assert.equal(T.toMorse('SOS').output, '... --- ...');
  assert.equal(T.fromMorse('.... .. / - .... . .-. .'), 'HI THERE');
});

test('unicode helpers', () => {
  assert.equal(T.unicodeEscape('é😀'), '\\u00E9\\uD83D\\uDE00');
  assert.equal(T.unicodeUnescape('\\u00E9\\uD83D\\uDE00\\u{1F600}'), 'é😀😀');
  assert.equal(T.toCodePoints('A😀'), 'U+0041 U+1F600');
  assert.equal(T.fromCodePoints('U+0041 U+1F600'), 'A😀');
  const info = T.inspectCharacters('é')[0];
  assert.equal(info.utf8, 'C3 A9');
  assert.match(info.category, /^Ll/);
});

test('html entities', () => {
  assert.equal(T.htmlEncode(`<a href="x">Tom & 'Jerry'</a>`), '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#x27;Jerry&#x27;&lt;/a&gt;');
  assert.equal(T.htmlDecode('&amp; &#x27; &#39; &copy; &unknown;'), "& ' ' © &unknown;");
  assert.equal(T.htmlEncode('café', { mode: 'all' }), 'caf&eacute;');
});

test('whitespace visualizer counts invisible characters', () => {
  const r = T.visualizeWhitespace('a\tb \u00A0\u200B\n');
  assert.equal(r.counts.tabs, 1);
  assert.equal(r.counts.invisible, 2);
  assert.equal(r.counts.trailing, 1);
});

test('base64 and url encoding', () => {
  assert.equal(E.base64Encode('héllo'), 'aMOpbGxv');
  assert.equal(E.base64Decode('aMOpbGxv'), 'héllo');
  assert.equal(E.base64Encode('??>', { urlSafe: true, padding: false }), 'Pz8-');
  assert.equal(E.base64Decode('Pz8-'), '??>');
  assert.equal(E.base64Decode('data:text/plain;base64,aGk='), 'hi');
  assert.throws(() => E.base64Decode('a$b'), /not valid Base64/);
  assert.equal(E.urlEncode("a b&c=d/é!'"), "a%20b%26c%3Dd%2F%C3%A9!'");
  assert.equal(E.urlEncode("!'", { mode: 'strict' }), '%21%27');
  assert.equal(E.urlDecode('a+b%20c%zz'), 'a b c%zz');
  assert.deepEqual(E.fullyDecode('%2520'), { value: ' ', rounds: 2 });
  assert.equal(E.sniffMime(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0, 0)), 'image/png');
});

test('json parsing errors include line and column', () => {
  try {
    J.parseJson('{\n  "a": 1,\n}');
    assert.fail('should throw');
  } catch (e) {
    assert.equal(e.line, 3);
    assert.match(e.hint, /Trailing commas/);
  }
});

test('json transformations', () => {
  assert.equal(J.formatJson('{"b":1,"a":[1,2]}', { indent: 2, sortKeys: true }), '{\n  "a": [\n    1,\n    2\n  ],\n  "b": 1\n}');
  assert.equal(J.minifyJson('{ "a" : 1 }').output, '{"a":1}');
  const flat = J.flattenJson({ a: { b: 1, c: [1, { d: 2 }] }, e: {} });
  assert.deepEqual(flat, { 'a.b': 1, 'a.c.0': 1, 'a.c.1.d': 2, e: {} });
  assert.deepEqual(J.unflattenJson({ 'a.b': 1, 'a.c.0': 1, 'a.c.1.d': 2 }), { a: { b: 1, c: [1, { d: 2 }] } });
  assert.equal(J.jsonEscape('He said "hi"\n'), '"He said \\"hi\\"\\n"');
  assert.equal(J.jsonUnescape('"He said \\"hi\\"\\n"'), 'He said "hi"\n');
  assert.equal(J.jsonUnescape('line\\tTab'), 'line\tTab');
});

test('jsonpath queries', () => {
  const store = { store: { book: [{ title: 'A', price: 8, author: 'X' }, { title: 'B', price: 22, author: 'Y', isbn: '1' }, { title: 'C', price: 9 }], bicycle: { price: 19 } } };
  assert.deepEqual(J.jsonPath(store, '$.store.book[*].title').map((n) => n.value), ['A', 'B', 'C']);
  assert.deepEqual(J.jsonPath(store, '$..price').map((n) => n.value), [8, 22, 9, 19]);
  assert.deepEqual(J.jsonPath(store, '$.store.book[?(@.price < 10)].title').map((n) => n.value), ['A', 'C']);
  assert.deepEqual(J.jsonPath(store, '$.store.book[?(@.isbn)].title').map((n) => n.value), ['B']);
  assert.deepEqual(J.jsonPath(store, '$.store.book[-1:].title').map((n) => n.value), ['C']);
  assert.deepEqual(J.jsonPath(store, '$.store.book[0,2].title').map((n) => n.value), ['A', 'C']);
  assert.deepEqual(J.jsonPath(store, "$.store.book[?(@.author == 'Y' || @.price > 8.5)].title").map((n) => n.value), ['B', 'C']);
  assert.equal(J.jsonPath(store, '$.store.book[1]')[0].path, '$.store.book[1]');
});

test('json to typescript and schema', () => {
  const ts = J.jsonToTypeScript({ id: 1, name: 'a', tags: ['x'], owner: { email: 'e' }, items: [{ a: 1 }, { a: 2, b: 'z' }], note: null });
  assert.match(ts, /export interface Root \{/);
  assert.match(ts, /tags: string\[\];/);
  assert.match(ts, /owner: Owner;/);
  assert.match(ts, /b\?: string;/);
  assert.match(ts, /note\?: null;/);
  const schema = J.inferSchema({ id: 1, email: 'a@b.co', list: [1, 2.5] });
  assert.equal(schema.properties.id.type, 'integer');
  assert.equal(schema.properties.email.format, 'email');
  assert.equal(schema.properties.list.items.type, 'number');
});

test('json diff ignores key order', () => {
  const d = J.jsonDiff({ a: 1, b: { c: 2 }, x: [1] }, { b: { c: 3 }, a: 1, y: true, x: [1, 2] });
  assert.deepEqual(d.map((c) => `${c.type}:${c.path}`), ['changed:$.b.c', 'added:$.x[1]', 'removed:$.x', 'added:$.y'].filter((s) => s !== 'removed:$.x'));
});

test('line diff', () => {
  const { stats, rows } = D.diffLines('a\nb\nc', 'a\nB\nc\nd');
  assert.deepEqual(stats, { added: 2, removed: 1 });
  const sbs = D.sideBySide(rows);
  assert.equal(sbs[1].type, 'change');
  const u = D.unifiedDiff('a\nb\nc', 'a\nx\nc');
  assert.match(u, /@@ -1,3 \+1,3 @@/);
  assert.match(u, /-b\n\+x/);
  assert.equal(D.diffLines('A ', 'a', { ignoreCase: true, ignoreWhitespace: true }).stats.added, 0);
});

test('regex helpers', () => {
  const m = R.findMatches('(?<y>\\d{4})-(\\d{2})', 'g', 'due 2025-03 or 2025-04');
  assert.equal(m.length, 2);
  assert.equal(m[0].named.y, '2025');
  assert.equal(R.replaceAll('(\\d+)', 'g', 'a1b22', '<$1>'), 'a<1>b<22>');
  assert.deepEqual(R.splitBy('\\s*,\\s*', '', 'a, b,,c', { removeEmpty: true }), ['a', 'b', 'c']);
  assert.deepEqual(R.extract('(\\w+)@', 'g', 'x@a y@b x@c', { group: 1, unique: true }), ['x', 'y']);
  assert.equal(T.regexEscape('a.b*c'), 'a\\.b\\*c');
  assert.throws(() => R.compile('(', ''), /Unterminated group/);
  for (const p of R.PATTERNS) {
    assert.ok(R.findMatches(p.pattern, p.flags, p.sample).length > 0, `pattern "${p.name}" should match its sample`);
  }
});

test('hashes and hmac', async () => {
  assert.equal(C.toHexString(await C.digest('SHA-256', 'abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(C.toHexString(await C.digest('SHA-1', 'abc')), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(C.toHexString(await C.hmac('SHA-256', 'key', 'The quick brown fox jumps over the lazy dog')), 'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
});

test('identifiers', () => {
  assert.match(C.uuidV4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const a = C.uuidV7(1700000000000);
  const b = C.uuidV7(1700000000000);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  assert.ok(a < b, 'v7 must be monotonic within a millisecond');
  assert.equal(C.parseUuid(a).timestamp, new Date(1700000000000).toISOString());
  assert.equal(C.nanoid(10).length, 10);
  assert.match(C.randomFromAlphabet('01', 64), /^[01]{64}$/);
  assert.equal(C.secretKey(256).length, 64);
  assert.equal(C.parseUuid('6ba7b810-9dad-11d1-80b4-00c04fd430c8').version, 1);
});

test('totp matches RFC 6238 vectors', async () => {
  const secret = T.base32EncodeBytes(new TextEncoder().encode('12345678901234567890'));
  const r = await C.totp(secret, { digits: 8, time: 59000 });
  assert.equal(r.code, '94287082');
  const r2 = await C.totp(secret, { digits: 8, time: 1111111109000 });
  assert.equal(r2.code, '07081804');
  const p = C.parseOtpauth('otpauth://totp/ACME:jo%40x.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME&digits=6');
  assert.equal(p.issuer, 'ACME');
  assert.equal(p.label, 'ACME:jo@x.com');
});

test('key generation produces OpenSSH and PEM output', async () => {
  for (const type of ['Ed25519', 'ECDSA P-256', 'RSA 2048']) {
    const k = await C.generateKeyPair(type, 'me@host');
    assert.match(k.publicPem, /^-----BEGIN PUBLIC KEY-----/);
    assert.match(k.privatePem, /^-----BEGIN PRIVATE KEY-----/);
    assert.match(k.sshPrivate, /^-----BEGIN OPENSSH PRIVATE KEY-----/);
    assert.match(k.sshPublic, /^(ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa) \S+ me@host$/);
    assert.match(k.fingerprint, /^SHA256:/);
  }
});

test('jwt sign, decode and verify', async () => {
  const token = await JWT.signJwt({ payload: { sub: '1', exp: 4102444800 }, alg: 'HS256', secret: 'secret' });
  const dec = JWT.decodeJwt(token);
  assert.equal(dec.header.alg, 'HS256');
  assert.equal(dec.payload.sub, '1');
  assert.equal((await JWT.verifyJwt(token, { secret: 'secret' })).valid, true);
  assert.equal((await JWT.verifyJwt(token, { secret: 'nope' })).valid, false);
  const known = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  assert.equal((await JWT.verifyJwt(known, { secret: 'your-256-bit-secret' })).valid, true);
  for (const [alg, type] of [['ES256', 'ECDSA P-256'], ['EdDSA', 'Ed25519']]) {
    const k = await C.generateKeyPair(type);
    const t = await JWT.signJwt({ payload: { a: 1 }, alg, privateKey: k.privatePem });
    assert.equal((await JWT.verifyJwt(t, { publicKey: k.publicPem })).valid, true, alg);
  }
  const rsa = await C.generateKeyPair('RSA 2048');
  for (const alg of ['RS256', 'PS256']) {
    const t = await JWT.signJwt({ payload: { a: 1 }, alg, privateKey: JSON.stringify(rsa.privateJwk) });
    assert.equal((await JWT.verifyJwt(t, { publicKey: JSON.stringify(rsa.publicJwk) })).valid, true, alg);
  }
  assert.throws(() => JWT.decodeJwt('a.b'), /3 dot-separated/);
});

test('url tools', () => {
  const p = W.parseUrl('https://user:pw@example.com:8080/a/b%20c?x=1&y=two#frag');
  assert.equal(p.port, '8080');
  assert.deepEqual(p.pathSegments, ['a', 'b c']);
  assert.equal(p.params.length, 2);
  const c = W.cleanUrl('https://shop.example/p?id=5&utm_source=x&fbclid=abc&gclid=1#top');
  assert.equal(c.url, 'https://shop.example/p?id=5#top');
  assert.equal(c.removed.length, 3);
  assert.equal(W.cleanUrl('https://www.amazon.in/Some-Product/dp/B0ABCDEFGH/ref=sr_1_1?keywords=x&qid=1&sr=8-1').url, 'https://www.amazon.in/dp/B0ABCDEFGH');
  assert.equal(W.cleanUrl('https://a.com/?utm_medium=x&fbclid=1', { utmOnly: true }).url, 'https://a.com/?fbclid=1');
  assert.deepEqual(W.parseQuery('?a=1&b=hello+world&c').map((x) => [x.key, x.value]), [['a', '1'], ['b', 'hello world'], ['c', '']]);
  assert.equal(W.buildQuery([{ key: 'q', value: 'a b&c' }], { base: 'https://x.com/s' }), 'https://x.com/s?q=a%20b%26c');
  assert.equal(W.buildUtm('example.com', { source: 'Newsletter', medium: 'email', campaign: 'Spring Sale' }), 'https://example.com/?utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale');
  const g = W.parseGitHubUrl('https://github.com/octo/repo/blob/main/src/index.js');
  assert.equal(g.rawUrl, 'https://raw.githubusercontent.com/octo/repo/main/src/index.js');
  assert.equal(W.parseGitHubUrl('git@github.com:octo/repo.git').repo, 'repo');
});

test('curl parsing and code generation', () => {
  const req = H.parseCurl(`curl -X POST 'https://api.example.com/v1/items?x=1' \\\n  -H 'Content-Type: application/json' -H "Authorization: Bearer abc" \\\n  -d '{"name":"pen","qty":2}'`);
  assert.equal(req.method, 'POST');
  assert.equal(req.headers.length, 2);
  assert.equal(req.body, '{"name":"pen","qty":2}');
  assert.match(H.toFetch(req), /body: JSON\.stringify\(\{/);
  assert.match(H.toAxios(req), /data: \{/);
  assert.match(H.toPython(req), /json=payload/);
  assert.match(H.toGo(req), /http\.NewRequest\("POST"/);
  assert.match(H.toPhp(req), /CURLOPT_POSTFIELDS/);
  assert.match(H.toHttpie(req), /^http --raw '\{"name":"pen","qty":2\}' POST 'https:\/\/api\.example\.com\/v1\/items\?x=1' 'Authorization:Bearer abc'$/);
  assert.deepEqual(H.parseCurl(H.toCurl(req)), req);
  const g = H.parseCurl('curl https://x.com -G -d a=1 -d b=2 -u me:pw');
  assert.equal(g.url, 'https://x.com?a=1&b=2');
  assert.equal(g.auth.username, 'me');
  assert.equal(H.parseCurl("curl --json '{\"a\":1}' x.com").method, 'POST');
});

test('html, css, xml and sql formatting', () => {
  const html = M.formatHtml('<div><p>Hello <b>world</b></p><br><ul><li>a</li></ul></div>');
  assert.equal(html, '<div>\n  <p>Hello <b>world</b></p>\n  <br>\n  <ul>\n    <li>a</li>\n  </ul>\n</div>');
  assert.equal(M.minifyHtml('<div>\n  <!-- c -->\n  <p>Hi   there</p>\n</div>'), '<div><p>Hi there</p></div>');
  assert.equal(M.formatCss('a,b{color:red;margin:0}@media (max-width:600px){a{color:blue}}'), 'a,\nb {\n  color: red;\n  margin: 0;\n}\n\n@media (max-width:600px) {\n  a {\n    color: blue;\n  }\n}');
  assert.equal(M.minifyCss('a {\n  color : #ffffff ;\n  margin: 0px 0.5em; /* x */\n  content: "a  b";\n}'), 'a{color:#fff;margin:0 .5em;content:"a  b"}');
  assert.equal(M.validateXml('<a><b>1</b></a>').valid, true);
  const bad = M.validateXml('<a>\n<b></c></a>');
  assert.equal(bad.valid, false);
  assert.equal(bad.errors[0].line, 2);
  assert.equal(M.validateXml('<a x="1" x="2"/>').errors[0].message, 'Duplicate attribute "x".');
  assert.equal(M.formatXml('<a><b>1</b><c/><d></d></a>'), '<a>\n  <b>1</b>\n  <c/>\n  <d/>\n</a>');
  assert.equal(M.minifySql("SELECT a,\n  b -- c\nFROM t\nWHERE x = 'a  b' AND f( 1 ,2 )"), "SELECT a, b FROM t WHERE x = 'a  b' AND f(1, 2)");
});

test('csv and sql generation', () => {
  const { rows } = DA.parseCsv('a,b\n1,"x, ""y"""\n2,\n');
  assert.deepEqual(rows, [['a', 'b'], ['1', 'x, "y"'], ['2', '']]);
  const r = DA.csvToSql('id,name,price\n1,Pen,2.5\n2,O\'Reilly,3', { table: 'items' });
  assert.match(r.sql, /CREATE TABLE items \(\n  id INTEGER,\n  name VARCHAR\(50\),\n  price NUMERIC\n\);/);
  assert.match(r.sql, /\(2, 'O''Reilly', 3\)/);
  const j = DA.jsonToSql([{ id: 1, ok: true, meta: { a: 1 } }], { dialect: 'MySQL', table: 'order' });
  assert.match(j.sql, /INSERT INTO `order` \(id, ok, meta\) VALUES\n  \(1, TRUE, '\{"a":1\}'\);/);
  assert.equal(DA.inClause('1\n2\n2\n3').sql, 'IN (1, 2, 3)');
  assert.equal(DA.inClause("a, b'c", { column: 'name' }).sql, "name IN ('a', 'b''c')");
  const recs = DA.generateRecords(DA.PRESETS.users, 5, 42);
  assert.equal(recs.length, 5);
  assert.deepEqual(DA.generateRecords(DA.PRESETS.users, 5, 42), recs, 'seeded output is reproducible');
  assert.match(recs[0].email, /@/);
  assert.deepEqual(Object.keys(DA.parseSchema('id: id\nname: fullName')), ['id', 'name']);
  assert.match(DA.toCsv([{ a: 'x,y', b: 1 }], ['a', 'b']), /^a,b\n"x,y",1$/);
});

test('cron', () => {
  assert.equal(DV.describeCron('*/15 * * * *'), 'Every 15 minutes.');
  assert.equal(DV.describeCron('30 9 * * 1-5'), 'At 09:30, on Monday through Friday.');
  const runs = DV.nextRuns('0 9 * * 1', 3, new Date(Date.UTC(2024, 0, 1, 10)), { utc: true });
  assert.deepEqual(runs.map((d) => d.toISOString()), ['2024-01-08T09:00:00.000Z', '2024-01-15T09:00:00.000Z', '2024-01-22T09:00:00.000Z']);
  const leap = DV.nextRuns('0 0 29 2 *', 1, new Date(Date.UTC(2024, 2, 1)), { utc: true });
  assert.equal(leap[0].toISOString(), '2028-02-29T00:00:00.000Z');
  assert.throws(() => DV.parseCron('61 * * * *'), /out of range/);
  assert.equal(DV.nextRuns('@daily', 1, new Date(Date.UTC(2024, 0, 1, 5)), { utc: true })[0].toISOString(), '2024-01-02T00:00:00.000Z');
});

test('semver', () => {
  assert.equal(DV.compareSemver('1.0.0-alpha', '1.0.0-alpha.1'), -1);
  assert.equal(DV.compareSemver('1.0.0-beta.11', '1.0.0-beta.2'), 1);
  assert.equal(DV.compareSemver('1.0.0', '1.0.0-rc.1'), 1);
  assert.equal(DV.bumpSemver('1.2.3', 'minor'), '1.3.0');
  assert.equal(DV.bumpSemver('1.2.3', 'prerelease', 'beta'), '1.2.4-beta.0');
  assert.equal(DV.bumpSemver('1.2.4-beta.0', 'prerelease'), '1.2.4-beta.1');
  assert.equal(DV.bumpSemver('2.0.0-rc.1', 'major'), '2.0.0');
  assert.ok(DV.satisfies('1.4.2', '^1.2.0'));
  assert.ok(!DV.satisfies('2.0.0', '^1.2.0'));
  assert.ok(DV.satisfies('0.2.5', '^0.2.3'));
  assert.ok(!DV.satisfies('0.3.0', '^0.2.3'));
  assert.ok(DV.satisfies('1.2.9', '~1.2.3'));
  assert.ok(!DV.satisfies('1.3.0', '~1.2.3'));
  assert.ok(DV.satisfies('1.5.0', '1.2.3 - 1.x'));
  assert.ok(DV.satisfies('3.1.0', '<2 || >=3.0.0'));
  assert.ok(!DV.satisfies('1.3.0-beta', '^1.2.0'));
  assert.ok(DV.satisfies('1.2.0-beta.2', '>=1.2.0-beta.1 <1.3.0'));
  assert.equal(DV.maxSatisfying(['1.2.0', '1.9.1', '2.0.0'], '^1'), '1.9.1');
});

test('chmod', () => {
  const p = DV.chmodFromOctal('4755');
  assert.equal(DV.chmodSymbolic(p), 'rwsr-xr-x');
  assert.equal(DV.chmodToOctal(DV.chmodFromSymbolic('rw-r--r--')), '644');
  assert.deepEqual(DV.umaskResult('022'), { files: '644', directories: '755' });
});

test('commit and branch names', () => {
  const c = DV.buildCommit({ type: 'feat', scope: 'api', breaking: true, subject: 'Add pagination.', breakingDescription: 'page param required', issues: '12' });
  assert.equal(c.message, 'feat(api)!: add pagination\n\nBREAKING CHANGE: page param required\nRefs: #12');
  assert.equal(DV.branchName({ type: 'feature', ticket: 'JIRA-123', description: 'Add the login page for users!' }), 'feature/JIRA-123-add-login-page-users');
});

test('user agent parsing', () => {
  const ua = DV.parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.2592.68');
  assert.equal(ua.browser, 'Microsoft Edge');
  assert.equal(ua.os, 'Windows');
  assert.equal(ua.engine, 'Blink');
  const ios = DV.parseUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1');
  assert.equal(ios.browser, 'Safari');
  assert.equal(ios.os, 'iOS');
  assert.equal(ios.osVersion, '17.5');
  assert.equal(ios.device, 'Mobile');
  const android = DV.parseUserAgent('Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36');
  assert.equal(android.vendor, 'Samsung');
  assert.equal(android.model, 'SM-S918B');
  assert.equal(DV.parseUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)').bot, true);
});

test('network math', () => {
  const i = N.cidrInfo('192.168.1.77/26');
  assert.equal(i.network, '192.168.1.64');
  assert.equal(i.broadcast, '192.168.1.127');
  assert.equal(i.firstHost, '192.168.1.65');
  assert.equal(i.usableHosts, 62);
  assert.equal(i.netmask, '255.255.255.192');
  assert.equal(i.scope, 'Private (RFC 1918)');
  assert.equal(N.cidrInfo('10.0.0.0 255.0.0.0').prefix, 8);
  const s = N.splitSubnet('10.0.0.0/24', { count: 4 });
  assert.deepEqual(s.subnets.map((x) => x.cidr), ['10.0.0.0/26', '10.0.0.64/26', '10.0.0.128/26', '10.0.0.192/26']);
  assert.deepEqual(N.rangeToCidrs('192.168.0.1', '192.168.0.10'), ['192.168.0.1/32', '192.168.0.2/31', '192.168.0.4/30', '192.168.0.8/31', '192.168.0.10/32']);
  assert.equal(N.ipv4Formats('192.168.1.1').integer, '3232235777');
  assert.equal(N.parseIpAny('3232235777'), '192.168.1.1');
  const v6 = N.ipv6Info('2001:0db8:0000:0000:0000:ff00:0042:8329/64');
  assert.equal(v6.compressed, '2001:db8::ff00:42:8329');
  assert.equal(v6.type, 'Documentation (2001:db8::/32)');
  assert.equal(v6.network, '2001:db8::/64');
  assert.equal(N.compressIpv6(N.ipv6ToBigInt('2001:db8:0:0:1:0:0:1')), '2001:db8::1:0:0:1');
  assert.equal(N.ipv6Info('::ffff:192.0.2.1').ipv4, '192.0.2.1');
  assert.throws(() => N.ipv4ToInt('256.1.1.1'));
});

test('colors and contrast', () => {
  const c = DS.parseColor('#1e90ff');
  assert.deepEqual(c, { r: 30, g: 144, b: 255, a: 1 });
  const f = DS.colorFormats(c);
  assert.equal(f.hsl, 'hsl(209.6 100% 55.9%)');
  assert.deepEqual(DS.parseColor('rgb(30 144 255 / 50%)'), { r: 30, g: 144, b: 255, a: 0.5 });
  assert.deepEqual(DS.parseColor('hsl(0, 100%, 50%)'), { r: 255, g: 0, b: 0, a: 1 });
  const ok = DS.rgbToOklch({ r: 255, g: 0, b: 0 });
  assert.ok(Math.abs(ok.l - 0.628) < 0.001 && Math.abs(ok.c - 0.2577) < 0.001 && Math.abs(ok.h - 29.23) < 0.1);
  const back = DS.parseColor('oklch(0.628 0.2577 29.23)');
  assert.ok(Math.abs(back.r - 255) <= 1 && back.g <= 1 && back.b <= 1);
  assert.equal(DS.contrastRatio({ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 }).ratio, 21);
  const g = DS.contrastRatio(DS.parseColor('#767676'), DS.parseColor('#ffffff'));
  assert.equal(g.ratio, 4.54);
  assert.equal(g.normalAA, true);
  const sug = DS.suggestForeground(DS.parseColor('#aaaaaa'), DS.parseColor('#ffffff'));
  assert.ok(DS.contrastRatio(DS.parseColor(sug.color), DS.parseColor('#ffffff')).ratio >= 4.5);
});

test('css unit math and number bases', () => {
  const cl = DS.clampCss({ minSize: 16, maxSize: 24, minViewport: 320, maxViewport: 1280 });
  assert.equal(cl.css, 'clamp(1rem, 0.8333rem + 0.8333vw, 1.5rem)');
  assert.equal(cl.sizeAt(800), 20);
  assert.equal(DS.pxToRem(24), 1.5);
  assert.equal(DS.viewportUnits(192, 1920, 1080).vw, 10);
  assert.deepEqual(DS.snapToGrid(13).nearest, 16);
  assert.equal(DS.goldenRatio(100).larger, 61.803);
  assert.equal(DS.formatBigInt(DS.parseBigInt('ff', 16), 2), '11111111');
  assert.equal(DS.formatBigInt(DS.parseBigInt('123456789012345678901234567890', 10), 36), 'byw97um9s91dlz68tsi');
  assert.equal(DS.twosComplement(-1n, 8), '11111111');
});

test('time conversions', () => {
  assert.equal(TM.parseTimeInput('1700000000').detectedUnit, 's');
  assert.equal(TM.parseTimeInput('1700000000000').date.toISOString(), '2023-11-14T22:13:20.000Z');
  const f = TM.timeFormats(new Date('2023-11-14T22:13:20Z'), 'Asia/Kolkata');
  assert.equal(f.iso8601Zone, '2023-11-15T03:43:20+05:30');
  assert.equal(f.unixSeconds, '1700000000');
  assert.equal(TM.isoWeek(new Date('2021-01-03T00:00:00Z')).week, 53);
});

test('reference data', () => {
  assert.equal(REF.HTTP_STATUS.find((s) => s.code === 404).name, 'Not Found');
  assert.equal(REF.lookupMime('.png')[0].mime, 'image/png');
  assert.ok(REF.lookupMime('application/json').some((x) => x.ext === 'json'));
  assert.match(REF.buildGitignore(['Node', 'macOS']), /node_modules\/[\s\S]*\.DS_Store/);
  assert.equal(REF.ASCII_TABLE[65].char, 'A');
});

import { imageMetadata,eraseBackground } from '../src/lib/image.js';
import { pageRanges } from '../src/lib/pdf.js';
import { convertUnits } from '../src/lib/units.js';
import { invoiceTotals } from '../src/lib/invoice.js';
import { columnStats,aggregate } from '../src/lib/csv.js';
import { gradientCss,wordStats,entropy,words } from '../src/lib/writing.js';

test('EXIF orientation and lossless segment removal',()=>{
  const tiff=[73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0];
  const payload=[69,120,105,102,0,0,...tiff];
  const bytes=Uint8Array.from([255,216,255,225,0,payload.length+2,...payload,255,237,0,3,42,255,218,0,2,42,255,217]);
  const meta=imageMetadata(bytes);
  assert.equal(meta.details.Orientation,6);assert.equal(meta.removed,2);
  assert.deepEqual([...Buffer.concat(meta.parts)],[255,216,255,218,0,2,42,255,217]);
  assert.throws(()=>imageMetadata(bytes.slice(0,11)),/Truncated/);
});
test('edge-connected color removal preserves interior islands',()=>{
  const pixels=new Uint8ClampedArray(5*5*4).fill(255);
  for(const i of [7,11,13,17])pixels[i*4]=0;
  eraseBackground(pixels,5,5,[255,255,255],0,true,false);
  assert.equal(pixels[3],0);assert.equal(pixels[12*4+3],255);
});
test('PDF ranges preserve source order and reject out-of-bounds pages',()=>{
  assert.deepEqual(pageRanges('1-3, 5, 8-',9),[[0,1,2],[4],[7,8]]);
  for(const bad of ['0','1-10','3-2','1,','1.5'])assert.throws(()=>pageRanges(bad,9));
});
test('SI, binary and affine units',()=>{
  assert.equal(convertUnits('Length','km',1).m,1000);
  assert.equal(convertUnits('Temperature','°F',32).K,273.15);
  assert.equal(convertUnits('Data','KiB',1).B,1024);
  assert.equal(convertUnits('Data','KB',1).B,1000);
});
test('invoice line discount and split tax reconcile in minor units',()=>{
  const totals=invoiceTotals([{qty:'3',rate:'0.10',tax:'18'}],'10','CGST + SGST');
  assert.deepEqual(totals,{Subtotal:'0.30',Discount:'0.03',Taxable:'0.27',CGST:'0.02',SGST:'0.03',Total:'0.32'});
  assert.equal(invoiceTotals([{qty:'1.50',rate:'2.35',tax:'0'}]).Total,'3.53');
  assert.throws(()=>invoiceTotals([],101));assert.throws(()=>invoiceTotals([{qty:'-1',rate:'1',tax:'0'}]));
});
test('CSV statistics distinguish zero and missing values',()=>{
  const rows=[['A','2'],['A','0'],['B',''],['B','4']];
  assert.deepEqual(columnStats(rows,1),{type:'Number',empty:1,unique:3,min:0,max:4,mean:2});
  assert.deepEqual(aggregate(rows,0,1,'Average'),[['A',1],['B',4]]);
  assert.deepEqual(aggregate(rows,0,1,'Count'),[['A',2],['B',2]]);
});
test('gradient stop order, word boundaries and password entropy',()=>{
  assert.equal(gradientCss('linear',90,[{at:100,color:'#ffffff'},{at:0,color:'#000000'}]),'linear-gradient(90deg, #000000 0%, #ffffff 100%)');
  assert.equal(entropy(8,16),32);assert.equal(new Set(words).size,words.length);assert.ok(words.length<=256);
  const s=wordStats('Hello!\n\nHello again.');assert.equal(s.words,3);assert.equal(s.paragraphs,2);assert.deepEqual(s.keywords[0],['hello',2]);
});
test('PNG text removal preserves image chunks; progressive JPEG strips inter-scan APP13',()=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  const text=Buffer.from([0,0,0,3,116,69,88,116,97,0,98,0,0,0,0]);
  const meta=imageMetadata(Buffer.concat([png.subarray(0,33),text,png.subarray(33)]));
  assert.deepEqual(Buffer.concat(meta.parts),png);
  assert.deepEqual(meta.details,{Width:1,Height:1});
  const scan=[255,218,0,2,41,255,0,42,255,208,22];
  const jpeg=Uint8Array.from([255,216,...scan,255,237,0,3,23,...scan,255,217]);
  assert.deepEqual([...Buffer.concat(imageMetadata(jpeg).parts)],[255,216,...scan,...scan,255,217]);
});
test('object protection closes a broken outline without erasing the matching interior',async()=>{
  const {borderColor,removeBackdrop}=await import('../src/lib/image.js');
  const n=21,p=new Uint8ClampedArray(n*n*4).fill(255);
  for(let y=5;y<=15;y++)for(let x=5;x<=15;x++){
    if((x===5||x===15||y===5||y===15)&&!(y===5&&x===10))p[(y*n+x)*4]=0;
  }
  assert.deepEqual(borderColor(p,n,n),[255,255,255]);
  removeBackdrop(p,n,n,[255,255,255],20,true);
  assert.equal(p[3],0);assert.equal(p[(10*n+10)*4+3],255);
  assert.equal(p[(10*n+5)*4+3],255);
});

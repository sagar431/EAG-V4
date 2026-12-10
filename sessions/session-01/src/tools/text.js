// Text, case and character-encoding tools.
import { h } from '../ui/dom.js';
import { dataTable, kvTable, inputPane, checkbox, options, button } from '../ui/components.js';
import { transformTool } from '../ui/transform.js';
import * as T from '../lib/text.js';
import { debounce } from '../ui/dom.js';

const SAMPLE_PHRASE = 'user account ID\nhttpRequestTimeout\nThe quick brown fox';

const caseTool = (id, name, fn, example) => ({
  id, name, category: 'Text', tags: ['text'], description: `Convert text to ${name}`, keywords: `case convert ${example}`,
  render: transformTool({ placeholder: 'One phrase per line…', sample: SAMPLE_PHRASE, rows: 6, run: (s) => fn(s) }),
});

export default [
  caseTool('camel-case', 'camelCase', T.toCamel, 'camel'),
  caseTool('pascal-case', 'PascalCase', T.toPascal, 'pascal upper camel'),
  caseTool('snake-case', 'snake_case', T.toSnake, 'snake underscore'),
  caseTool('kebab-case', 'kebab-case', T.toKebab, 'kebab dash hyphen'),
  caseTool('constant-case', 'CONSTANT_CASE', T.toConstant, 'constant screaming upper snake'),
  caseTool('dot-case', 'dot.case', T.toDot, 'dot'),
  caseTool('path-case', 'path/case', T.toPath, 'path slash'),
  caseTool('lowercase', 'lowercase', T.toLower, 'lower'),
  caseTool('uppercase', 'UPPERCASE', T.toUpper, 'upper caps'),
  {
    id: 'title-case', name: 'Title Case', category: 'Text', tags: ['text'], description: 'Convert text to Title Case', keywords: 'headline capitalize',
    render: transformTool({
      placeholder: 'the lord of the rings', sample: 'the lord of the rings\na tale of two cities',
      options: [{ id: 'small', label: 'Keep small words lowercase', type: 'checkbox', default: true }],
      run: (s, o) => T.toTitle(s, { smallWords: o.small }),
    }),
  },
  {
    id: 'sentence-case', name: 'Sentence case', category: 'Text', tags: ['text'], description: 'Convert text to Sentence case', keywords: 'capitalize first',
    render: transformTool({ sample: 'THIS IS SHOUTING. please calm down! i will.', run: T.toSentence }),
  },
  {
    id: 'slug-generator', name: 'Slug Generator', category: 'Text', tags: ['text'], description: 'Turn titles into clean URL slugs', keywords: 'permalink url seo',
    render: transformTool({
      sample: 'Crème Brûlée & Café: 10 Recipes You’ll Love!', rows: 4,
      options: [
        { id: 'sep', label: 'Separator', type: 'select', choices: [['-', 'Hyphen -'], ['_', 'Underscore _'], ['.', 'Dot .']], default: '-' },
        { id: 'max', label: 'Max length', type: 'number', default: 0, min: 0 },
        { id: 'lower', label: 'Lowercase', type: 'checkbox', default: true },
      ],
      run: (s, o) => T.slugify(s, { separator: o.sep, maxLength: o.max, lowercase: o.lower }),
    }),
  },
  {
    id: 'whitespace-visualizer', name: 'Whitespace Visualizer', category: 'Text', tags: ['text'], description: 'Reveal tabs, NBSPs and invisible characters', keywords: 'zero width space nbsp tab trailing invisible',
    render(root, ctx) {
      const view = h('pre.ws-view');
      const stats = h('div');
      const pane = inputPane({ label: 'Input', value: ctx.input ?? '', placeholder: 'Paste text that behaves strangely…', oninput: debounce(update, 100) });
      function update() {
        const r = T.visualizeWhitespace(pane.get());
        view.replaceChildren(...r.segments.map((s) => (s.type === 'text' ? document.createTextNode(s.value) : h(`span.ws.${s.type}${s.trailing ? '.trailing' : ''}`, { title: s.codePoint ? `U+${s.codePoint.toString(16).toUpperCase().padStart(4, '0')}` : s.type }, s.value))));
        stats.replaceChildren(kvTable([['Spaces', r.counts.spaces], ['Tabs', r.counts.tabs], ['Line feeds', r.counts.newlines], ['Carriage returns', r.counts.carriageReturns], ['Invisible / special', r.counts.invisible], ['Lines with trailing whitespace', r.counts.trailing]], { copyable: false }));
      }
      root.append(
        pane,
        options(
          button('Remove invisible characters', () => pane.set(T.removeInvisible(pane.get())), { kind: 'ghost' }),
          button('Trim trailing whitespace', () => pane.set(pane.get().split('\n').map((l) => l.replace(/[ \t\r\u00A0]+$/, '')).join('\n')), { kind: 'ghost' }),
          button('Tabs → 2 spaces', () => pane.set(pane.get().replace(/\t/g, '  ')), { kind: 'ghost' }),
          button('Sample', () => pane.set('Hello\u00A0world\t\u200Bhidden  \nCRLF line\r\nend'), { kind: 'ghost' }),
        ),
        h('h3', 'Visualized'), view, stats,
      );
      update();
    },
  },
  {
    id: 'hex-encoder', name: 'Hex Encoder', category: 'Encoding', tags: ['text'], description: 'Text to hexadecimal UTF-8 bytes', keywords: 'hex hexadecimal bytes',
    render: transformTool({
      sample: 'Hello, ₹ world 👋',
      options: [
        { id: 'sep', label: 'Separator', type: 'select', choices: [[' ', 'Space'], ['', 'None'], [':', 'Colon'], [',', 'Comma'], ['\n', 'Newline']], default: ' ' },
        { id: 'upper', label: 'Uppercase', type: 'checkbox' },
        { id: 'prefix', label: '0x prefix', type: 'checkbox' },
      ],
      run: (s, o) => ({ output: T.toHex(s, { separator: o.sep, uppercase: o.upper, prefix: o.prefix }), meta: `${T.utf8Encode(s).length} bytes` }),
    }),
  },
  {
    id: 'hex-decoder', name: 'Hex Decoder', category: 'Encoding', tags: ['text'], description: 'Hexadecimal bytes back to text', keywords: 'hex decode bytes',
    render: transformTool({ sample: '48 65 6c 6c 6f 2c 20 e2 82 b9', placeholder: '48 65 6c 6c 6f or 0x48,0x65 or 48656c6c6f', run: (s) => T.fromHex(s) }),
  },
  {
    id: 'text-binary', name: 'Text ⇄ Binary', category: 'Encoding', tags: ['text'], description: 'Text to 8-bit binary and back', keywords: 'binary bits 01',
    render: transformTool({
      modes: [['encode', 'Text → Binary'], ['decode', 'Binary → Text']],
      sample: (m) => (m === 'encode' ? 'Hi!' : '01001000 01101001 00100001'),
      run: (s, o, m) => (m === 'encode' ? T.toBinary(s) : T.fromBinary(s)),
    }),
  },
  {
    id: 'text-ascii', name: 'Text ⇄ ASCII Codes', category: 'Encoding', tags: ['text'], description: 'Characters to decimal byte values and back', keywords: 'ascii decimal char codes bytes',
    render: transformTool({
      modes: [['encode', 'Text → Codes'], ['decode', 'Codes → Text']],
      sample: (m) => (m === 'encode' ? 'Hello' : '72 101 108 108 111'),
      options: [{ id: 'sep', label: 'Separator', type: 'select', choices: [[' ', 'Space'], [', ', 'Comma'], ['\n', 'Newline']], default: ' ' }],
      run: (s, o, m) => (m === 'encode' ? T.toDecimalBytes(s, o.sep) : T.fromDecimalBytes(s)),
    }),
  },
  {
    id: 'text-octal', name: 'Text ⇄ Octal', category: 'Encoding', tags: ['text'], description: 'Characters to octal byte values', keywords: 'octal base 8',
    render: transformTool({
      modes: [['encode', 'Text → Octal'], ['decode', 'Octal → Text']],
      sample: (m) => (m === 'encode' ? 'Hello' : '110 145 154 154 157'),
      run: (s, o, m) => (m === 'encode' ? T.toOctalBytes(s) : T.fromOctalBytes(s)),
    }),
  },
  {
    id: 'unicode-escape', name: 'Unicode Escape Converter', category: 'Encoding', tags: ['text'], description: 'Text ⇄ \\u escapes, code points and back', keywords: 'unicode escape \\u javascript java css',
    render: transformTool({
      modes: [['encode', 'Escape'], ['decode', 'Unescape']],
      sample: (m) => (m === 'encode' ? 'Café ☕ 😀' : 'Caf\\u00E9 \\u2615 \\uD83D\\uDE00'),
      options: [
        { id: 'style', label: 'Style', type: 'select', choices: [['u', '\\uXXXX (JS/Java/JSON)'], ['braces', '\\u{X} (ES6)'], ['css', '\\X (CSS)'], ['html', '&#xX; (HTML)']], default: 'u' },
        { id: 'all', label: 'Escape ASCII too', type: 'checkbox' },
      ],
      run: (s, o, m) => (m === 'encode' ? T.unicodeEscape(s, { all: o.all, style: o.style }) : T.unicodeUnescape(s)),
    }),
  },
  {
    id: 'unicode-code-points', name: 'Text ⇄ Unicode Code Points', category: 'Encoding', tags: ['text'], description: 'U+0041 notation for every character', keywords: 'unicode code point U+',
    render: transformTool({
      modes: [['encode', 'Text → U+'], ['decode', 'U+ → Text']],
      sample: (m) => (m === 'encode' ? 'A€😀' : 'U+0041 U+20AC U+1F600'),
      run: (s, o, m) => (m === 'encode' ? T.toCodePoints(s) : T.fromCodePoints(s)),
    }),
  },
  {
    id: 'base32', name: 'Base32 Encode / Decode', category: 'Encoding', tags: ['text'], description: 'RFC 4648 Base32 (used by TOTP secrets)', keywords: 'base32 totp rfc4648',
    render: transformTool({
      modes: [['encode', 'Encode'], ['decode', 'Decode']],
      sample: (m) => (m === 'encode' ? 'Hello!' : 'JBSWY3DPEE======'),
      options: [{ id: 'pad', label: 'Padding (=)', type: 'checkbox', default: true }],
      run: (s, o, m) => (m === 'encode' ? T.base32Encode(s, { padding: o.pad }) : T.base32Decode(s)),
    }),
  },
  {
    id: 'rot13', name: 'ROT13', category: 'Encoding', tags: ['text'], description: 'The classic letter-rotation cipher', keywords: 'rot13 caesar cipher spoiler',
    render: transformTool({ sample: 'Why did the chicken cross the road?', run: T.rot13 }),
  },
  {
    id: 'morse-code', name: 'Morse Code Translator', category: 'Encoding', tags: ['text'], description: 'Text ⇄ Morse code', keywords: 'morse dots dashes',
    render: transformTool({
      modes: [['encode', 'Text → Morse'], ['decode', 'Morse → Text']],
      sample: (m) => (m === 'encode' ? 'SOS Help' : '... --- ... / .... . .-.. .--.'),
      run: (s, o, m) => {
        if (m === 'decode') return T.fromMorse(s);
        const r = T.toMorse(s);
        return { output: r.output, meta: r.unknown.length ? `No Morse for: ${r.unknown.join(' ')}` : '' };
      },
      after(extra, res, o, m) {
        if (m !== 'encode' || !res.output) return;
        extra.append(button('Play audio', () => playMorse(res.output), { iconName: 'play', kind: 'ghost' }));
      },
    }),
  },
  {
    id: 'unicode-inspector', name: 'Unicode Character Inspector', category: 'Text', tags: ['text'], description: 'Code point, UTF-8/16 bytes and type of every character', keywords: 'unicode character inspector utf8 utf16 emoji',
    render(root, ctx) {
      const out = h('div');
      const pane = inputPane({ value: ctx.input ?? '', placeholder: 'Paste characters to inspect…', rows: 4, oninput: debounce(update, 120) });
      function update() {
        const chars = T.inspectCharacters(pane.get());
        const st = T.textStats(pane.get());
        pane.meta.textContent = `${st.characters} code points · ${pane.get().length} UTF-16 units · ${st.bytes} UTF-8 bytes`;
        out.replaceChildren(chars.length ? dataTable([
          { key: 'char', label: 'Char', render: (r) => h('span.big-char', r.char.trim() ? r.char : '␣') },
          { key: 'codePoint', label: 'Code point' }, { key: 'decimal', label: 'Dec' }, { key: 'utf8', label: 'UTF-8' },
          { key: 'utf16', label: 'UTF-16' }, { key: 'category', label: 'Category' }, { key: 'script', label: 'Script' }, { key: 'htmlEntity', label: 'HTML' },
        ], chars) : '');
      }
      root.append(pane, options(button('Sample', () => pane.set('Aé€😀\u200B한'), { kind: 'ghost' })), out);
      update();
    },
  },
];

let audioCtx;
function playMorse(code) {
  audioCtx ??= new AudioContext();
  const unit = 0.08;
  let t = audioCtx.currentTime + 0.05;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = 650;
  gain.gain.value = 0;
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
  for (const ch of code) {
    if (ch === '.' || ch === '-') {
      const d = ch === '.' ? unit : unit * 3;
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.setValueAtTime(0, t + d);
      t += d + unit;
    } else if (ch === ' ') t += unit * 2;
    else if (ch === '/') t += unit * 2;
    else if (ch === '\n') t += unit * 7;
  }
  osc.stop(t + 0.1);
}

export { checkbox };

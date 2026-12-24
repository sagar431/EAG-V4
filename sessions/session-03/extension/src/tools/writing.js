import { h, download, copyText, debounce } from '../ui/dom.js';
import { inputPane, kvTable, button, row, output, checkbox } from '../ui/components.js';
import { workspace } from '../ui/workspace.js';
import { wordStats, entropy, words, gradientCss } from '../lib/writing.js';
import { randomFromAlphabet } from '../lib/crypto.js';

function counter(root, ctx) {
  const pane = inputPane({ value: ctx.input, label: 'Text', oninput: debounce(update) });
  const result = h('div');
  const summary = () => result.innerText;
  root.append(
    pane,
    row(
      button('Copy report', () => copyText(summary())),
      button('Download report', () => download(summary(), 'word-count.txt'))
    ),
    result
  );
  function update() {
    const s = wordStats(pane.get());
    const limits = {
      X: 280,
      LinkedIn: 3000,
      Instagram: 2200,
      'Meta description (target)': 160,
      'SMS (GSM basic)': 160,
    };
    result.replaceChildren(
      kvTable([
        ['Words', s.words],
        ['Characters', s.characters],
        ['Excluding whitespace', s.compact],
        ['Sentences', s.sentences],
        ['Paragraphs', s.paragraphs],
        ['Reading at 200 wpm', Math.ceil(s.words / 200) + ' min'],
        ['Speaking at 130 wpm', Math.ceil(s.words / 130) + ' min'],
        ...Object.entries(limits).map(([key, n]) => [key, s.characters + ' / ' + n]),
        ...s.keywords.map(([k, n]) => [k, n + ' · ' + ((100 * n) / s.words).toFixed(1) + '%']),
      ])
    );
  }
  update();
}
function markdown(root, ctx) {
  const w = workspace(root);
  const pane = inputPane({
    label: 'Markdown',
    value: ctx.input ?? '# Notes\n\n- [ ] First task',
    oninput: debounce(render),
  });
  const preview = h('article.markdown-preview.print-content');
  w.result.append(h('div.editor-split', pane, preview));
  const parser = Promise.all([import('../vendor/marked.mjs'), import('../vendor/purify.mjs')]);
  async function render() {
    const [{ marked }, { default: purify }] = await parser;
    // Strip network-capable elements and attributes before inserting the fragment.
    preview.replaceChildren(
      purify.sanitize(marked.parse(pane.get()), {
        RETURN_DOM_FRAGMENT: true,
        ALLOWED_TAGS: [
          'p',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'blockquote',
          'pre',
          'code',
          'ul',
          'ol',
          'li',
          'strong',
          'em',
          'del',
          's',
          'a',
          'hr',
          'br',
          'table',
          'thead',
          'tbody',
          'tr',
          'th',
          'td',
          'input',
          'sup',
          'sub',
        ],
        ALLOWED_ATTR: ['href', 'title', 'align', 'type', 'disabled', 'checked', 'start'],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
      })
    );
    for (const control of preview.querySelectorAll('input')) {
      if (control.type === 'checkbox') control.disabled = true;
      else control.remove();
    }
    for (const link of preview.querySelectorAll('a')) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    w.status.textContent = wordStats(pane.get()).words + ' words';
  }
  for (const [name, before, after] of [
    ['Bold', '**', '**'],
    ['Heading', '## ', ''],
    ['Task', '- [ ] ', ''],
    ['Code', '\n```\n', '\n```'],
    ['Table', '| A | B |\n|---|---|\n| 1 | 2 |', ''],
  ]) {
    w.controls.append(
      button(name, () => {
        const t = pane.textarea;
        t.setRangeText(
          before + t.value.slice(t.selectionStart, t.selectionEnd) + after,
          t.selectionStart,
          t.selectionEnd,
          'end'
        );
        render();
        t.focus();
      })
    );
  }
  w.action('Download Markdown', () => download(pane.get(), 'notes.md'));
  w.action('Copy Markdown', () => copyText(pane.get()));
  w.action('Download HTML', async () => {
    await render();
    download('<!doctype html><meta charset="utf-8">' + preview.innerHTML, 'notes.html', 'text/html');
  });
  w.action('Print / Save PDF', async () => {
    await render();
    window.print();
  });
  w.safe(render)();
}
function password(root) {
  const w = workspace(root),
    mode = w.choice('Mode', ['Password', 'Passphrase']);
  const length = w.entry('Length', 20, 'number', { min: 1, max: 256 });
  const sets = [
    ['Lowercase', 'abcdefghijklmnopqrstuvwxyz'],
    ['Uppercase', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
    ['Digits', '0123456789'],
    ['Symbols', '!@#$%&*+=?-'],
  ];
  const checks = sets.map(([label]) => checkbox(label, { checked: true }));
  const similar = checkbox('Exclude look-alike characters', { checked: true });
  w.controls.append(...checks, similar);
  const out = output({ label: 'Generated password', rows: 2, filename: 'password.txt' });
  w.result.append(out);
  function generate() {
    const n = Number(length.value);
    if (!Number.isInteger(n) || n < 1 || n > 256) throw new Error('Choose a length from 1 to 256.');
    let alphabet = sets
      .filter((_, i) => checks[i].input.checked)
      .map((x) => x[1])
      .join('');
    if (similar.input.checked) alphabet = alphabet.replace(/[Il1O0o]/g, '');
    const phrase = mode.value === 'Passphrase';
    const indices = Array.from(words, (_, i) => String.fromCharCode(256 + i)).join('');
    const value = phrase
      ? [...randomFromAlphabet(indices, n)].map((c) => words[c.charCodeAt(0) - 256]).join('-')
      : randomFromAlphabet(alphabet, n);
    const bits = entropy(n, phrase ? words.length : alphabet.length);
    out.set(value);
    w.status.textContent =
      bits.toFixed(1) +
      ' bits · average offline guess time at 10¹⁰ guesses/s ≈ 10^' +
      ((bits - 1) * Math.log10(2) - 10).toFixed(1) +
      ' seconds';
  }
  mode.onchange = () => {
    length.value = mode.value === 'Password' ? 20 : 7;
    w.safe(generate)();
  };
  w.action('Generate', generate);
  generate();
}
function gradient(root) {
  const w = workspace(root),
    type = w.choice('Shape', ['linear', 'radial', 'conic']),
    angle = w.entry('Angle', 135, 'range', { min: 0, max: 360 });
  const preview = h('div.gradient-preview'),
    stopsBox = h('div'),
    out = output({ label: 'CSS and Tailwind', filename: 'gradient.css', rows: 4 });
  w.result.append(preview, stopsBox, out);
  let stops = [];
  function update() {
    const css = gradientCss(type.value, angle.value, stops);
    preview.style.background = css;
    out.set('background: ' + css + ';\n\nbg-[' + css.replaceAll(' ', '_') + ']');
  }
  function draw() {
    stopsBox.replaceChildren(
      ...stops.map((s, i) => {
        const color = h('input', {
          type: 'color',
          value: s.color,
          'aria-label': 'Stop color',
          oninput: (e) => {
            s.color = e.target.value;
            update();
          },
        });
        const at = h('input', {
          type: 'range',
          min: 0,
          max: 100,
          value: s.at,
          'aria-label': 'Stop position',
          oninput: (e) => {
            s.at = Number(e.target.value);
            update();
          },
        });
        return row(
          color,
          at,
          button('Remove', () => {
            if (stops.length > 2) {
              stops.splice(i, 1);
              draw();
            }
          })
        );
      })
    );
    update();
  }
  function preset(colors) {
    stops = colors.map((color, i) => ({ color, at: Math.round((i * 100) / (colors.length - 1)) }));
    draw();
  }
  type.onchange = angle.oninput = update;
  w.action('Sunset', () => preset(['#fa9960', '#ba305d', '#3c2462']));
  w.action('Ocean', () => preset(['#124779', '#55c9ac']));
  w.action('Random', () => preset(Array.from({ length: 3 }, () => '#' + randomFromAlphabet('0123456789abcdef', 6))));
  w.action('Add stop', () => {
    stops.push({ color: '#ffffff', at: 50 });
    draw();
  });
  preset(['#124779', '#55c9ac']);
}
export default [
  ['word-counter', 'Word Counter', 'Text', 'Count words, characters and keyword density.', counter],
  ['markdown-editor', 'Markdown Editor', 'Text', 'Write, preview and print Markdown locally.', markdown],
  ['gradient-generator', 'Gradient Generator', 'Design', 'Arrange color stops and export CSS.', gradient],
  [
    'password-generator',
    'Password Generator',
    'Security',
    'Generate random passwords and memorable passphrases.',
    password,
  ],
].map(([id, name, category, description, render]) => ({
  id,
  name,
  category,
  description,
  render,
  tags: ['text'],
  keywords: name,
}));

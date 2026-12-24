// Regular-expression tools.
import { h, debounce, copyText } from '../ui/dom.js';
import { inputPane, output, errorBox, options, input, button, checkbox, dataTable, notice, field } from '../ui/components.js';
import { transformTool } from '../ui/transform.js';
import * as R from '../lib/regex.js';
import { regexEscape } from '../lib/text.js';

const FLAG_INFO = [['g', 'global'], ['i', 'ignore case'], ['m', 'multiline'], ['s', 'dotAll'], ['u', 'unicode'], ['y', 'sticky']];

/** Pattern + flags editor shared by the regex tools. */
function patternEditor({ pattern = '', flags = 'g', onchange }) {
  const p = input({ value: pattern, mono: true, placeholder: 'Regular expression', oninput: debounce(onchange, 120), label: 'Pattern' });
  p.classList.add('wide');
  const boxes = FLAG_INFO.map(([f, label]) => {
    const c = checkbox(f, { checked: flags.includes(f), onchange });
    c.title = label;
    c.dataset.flag = f;
    return c;
  });
  const el = h('div.regex-editor', h('span.slash', '/'), p, h('span.slash', '/'), h('div.flags', boxes));
  el.pattern = () => p.value;
  el.flags = () => boxes.filter((b) => b.input.checked).map((b) => b.dataset.flag).join('');
  el.set = (pat, fl) => { p.value = pat; boxes.forEach((b) => { b.input.checked = fl.includes(b.dataset.flag); }); onchange(); };
  el.input = p;
  return el;
}

function highlight(text, matches) {
  const parts = [];
  let last = 0;
  matches.forEach((m, i) => {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(h(`mark.m${i % 2}`, { title: `Match ${i + 1} at ${m.index}` }, m.match || '∅'));
    last = m.end;
  });
  parts.push(text.slice(last));
  return parts;
}

export default [
  {
    id: 'regex-tester', name: 'Regex Tester', category: 'Developer', tags: ['text'], featured: true,
    description: 'Live matching, capture groups and replace', keywords: 'regex regexp regular expression test match replace capture group',
    render(root, ctx) {
      const err = errorBox();
      const view = h('pre.regex-view');
      const groups = h('div');
      const explainEl = h('div');
      const repl = input({ value: '[$<year>/$2]', mono: true, placeholder: 'Replacement, e.g. $1 or $<name>', oninput: debounce(run, 120), label: 'Replacement' });
      repl.classList.add('wide');
      const replOut = output({ rows: 4, label: 'Replaced', filename: 'replaced.txt' });
      const editor = patternEditor({ pattern: ctx.pattern ?? '(?<year>\\d{4})-(\\d{2})', flags: 'g', onchange: run });
      const pane = inputPane({ label: 'Test string', value: ctx.input ?? 'Invoices due 2025-03 or 2025-04; archived 2024-12.', rows: 6, oninput: debounce(run, 120) });
      function run() {
        const pattern = editor.pattern();
        const flags = editor.flags();
        const text = pane.get();
        if (!pattern) { view.replaceChildren(text); groups.replaceChildren(); replOut.set(''); err.clear(); pane.meta.textContent = ''; return; }
        try {
          const matches = R.findMatches(pattern, flags, text);
          err.clear();
          pane.meta.textContent = `${matches.length} match${matches.length === 1 ? '' : 'es'}`;
          view.replaceChildren(...highlight(text, matches));
          const maxGroups = Math.max(0, ...matches.map((m) => m.groups.length));
          const names = matches[0]?.named ? Object.keys(matches[0].named) : [];
          groups.replaceChildren(matches.length ? dataTable([
            { key: 'n', label: '#' }, { key: 'match', label: 'Match' }, { key: 'index', label: 'Index' },
            ...Array.from({ length: maxGroups }, (_, i) => ({ key: `g${i}`, label: `$${i + 1}${names[i] ? ` (${names[i]})` : ''}` })),
          ], matches.map((m, i) => ({ n: i + 1, match: m.match, index: `${m.index}–${m.end}`, ...Object.fromEntries(m.groups.map((g, j) => [`g${j}`, g ?? '—'])) }))) : notice('No matches.'));
          replOut.set(R.replaceAll(pattern, flags, text, repl.value));
          explainEl.replaceChildren(h('details', h('summary', 'Explain this pattern'), h('ul.explain', R.explain(pattern).map((t) => h('li', h('code', t.token), ' — ', t.description)))));
        } catch (e) {
          err.show(e.message);
          view.replaceChildren(text);
          groups.replaceChildren();
          replOut.set('');
        }
      }
      root.append(editor, err, pane, h('h3', 'Matches'), view, groups,
        h('h3', 'Replace'), field('Replacement', repl, 'Use $1, $2 for groups, $<name> for named groups, $& for the whole match.'), replOut,
        options(button('Copy as JS literal', () => copyText(`/${editor.pattern().replace(/\//g, '\\/')}/${editor.flags()}`), { kind: 'ghost', iconName: 'copy' })),
        explainEl);
      run();
    },
  },
  {
    id: 'regex-patterns', name: 'Regex Patterns', category: 'Developer', tags: ['text'],
    description: 'Ready-made patterns for emails, URLs, dates and more', keywords: 'regex library common patterns email url ip date phone',
    render(root, ctx) {
      const list = h('div.pattern-list');
      const search = input({ placeholder: 'Filter patterns…', oninput: () => draw() });
      function draw() {
        const q = search.value.toLowerCase();
        list.replaceChildren(...R.PATTERNS.filter((p) => !q || `${p.name} ${p.category}`.toLowerCase().includes(q)).map((p) => {
          const matches = R.findMatches(p.pattern, p.flags, p.sample);
          return h('div.pattern-card',
            h('div.pattern-head', h('strong', p.name), h('span.badge', p.category)),
            h('code.mono.block', `/${p.pattern}/${p.flags}`),
            h('div.sample', ...highlight(p.sample, matches)),
            p.note ? h('div.hint', p.note) : null,
            options(
              button('Copy', () => copyText(p.pattern), { kind: 'ghost', iconName: 'copy' }),
              button('Copy as /…/', () => copyText(`/${p.pattern.replace(/\//g, '\\/')}/${p.flags}`), { kind: 'ghost' }),
              button('Open in tester', () => ctx.open('regex-tester', { pattern: p.pattern, input: p.sample }), { kind: 'ghost' })));
        }));
      }
      root.append(search, list);
      draw();
    },
  },
  {
    id: 'regex-escape', name: 'Regex Escape', category: 'Developer', tags: ['text'],
    description: 'Escape special characters so text matches literally', keywords: 'regex escape literal special characters',
    render: transformTool({ sample: 'Price: $9.99 (approx.) [USD] *sale* a+b=c? path/to/file', rows: 4, run: regexEscape }),
  },
  {
    id: 'regex-splitter', name: 'Regex Splitter', category: 'Developer', tags: ['text'],
    description: 'Split text on a regular expression', keywords: 'regex split tokenize separate',
    render: transformTool({
      sample: 'apples, oranges;bananas |  grapes,,kiwi',
      options: [
        { id: 'pattern', label: 'Split on', type: 'text', default: '\\s*[,;|]\\s*' },
        { id: 'flags', label: 'Flags', type: 'text', default: '' },
        { id: 'empty', label: 'Remove empty', type: 'checkbox', default: true },
        { id: 'trim', label: 'Trim', type: 'checkbox', default: true },
        { id: 'join', label: 'Join with', type: 'select', choices: [['\n', 'Newline'], [', ', 'Comma'], ['\t', 'Tab'], ['json', 'JSON array']], default: '\n' },
      ],
      run: (s, o) => {
        const parts = R.splitBy(o.pattern || '\\n', o.flags || '', s, { removeEmpty: o.empty, trim: o.trim });
        return { output: o.join === 'json' ? JSON.stringify(parts, null, 2) : parts.join(o.join), meta: `${parts.length} parts` };
      },
    }),
  },
  {
    id: 'regex-extractor', name: 'Regex Match Extractor', category: 'Developer', tags: ['text'],
    description: 'Pull every match or capture group into a list', keywords: 'regex extract matches list grep capture',
    render: transformTool({
      sample: 'Contact ana@example.com, li@corp.io and ana@example.com. Support: help@devkit.dev',
      options: [
        { id: 'pattern', label: 'Pattern', type: 'text', default: '([\\w.+-]+)@([\\w-]+\\.[\\w.]+)' },
        { id: 'flags', label: 'Flags', type: 'text', default: 'gi' },
        { id: 'group', label: 'Group (0 = whole, n or name)', type: 'text', default: '0' },
        { id: 'unique', label: 'Unique', type: 'checkbox', default: true },
        { id: 'sort', label: 'Sort', type: 'checkbox' },
        { id: 'join', label: 'Output', type: 'select', choices: [['\n', 'One per line'], [', ', 'Comma separated'], ['json', 'JSON array']], default: '\n' },
      ],
      run: (s, o) => {
        if (!o.pattern) throw new Error('Enter a pattern.');
        const vals = R.extract(o.pattern, o.flags, s, { group: o.group, unique: o.unique, sort: o.sort });
        return { output: o.join === 'json' ? JSON.stringify(vals, null, 2) : vals.join(o.join), meta: `${vals.length} values` };
      },
    }),
  },
];

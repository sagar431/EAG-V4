// JSON and YAML tools.
import { h, debounce, copyText } from '../ui/dom.js';
import { inputPane, output, errorBox, options, select, input, button, checkbox, segmented, dataTable, notice, tabs, kvTable } from '../ui/components.js';
import { transformTool } from '../ui/transform.js';
import { jsonTree } from '../ui/jsontree.js';
import * as J from '../lib/json.js';
import * as D from '../lib/diff.js';
import { toCsv } from '../lib/data.js';
import yaml from '../vendor/js-yaml.mjs';

const SAMPLE = JSON.stringify({
  store: {
    name: 'DevKit Books',
    open: true,
    book: [
      { title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann', price: 39.99, tags: ['databases', 'distributed'] },
      { title: 'The Pragmatic Programmer', author: 'Hunt & Thomas', price: 29.5, isbn: '978-0135957059', tags: ['craft'] },
      { title: 'Clean Architecture', author: 'Robert C. Martin', price: 9.99, tags: [] },
    ],
    address: { city: 'Bengaluru', zip: '560001', geo: { lat: 12.97, lng: 77.59 } },
    manager: null,
  },
});

const indentOption = { id: 'indent', label: 'Indent', type: 'select', choices: [['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab'], ['1', '1 space']], default: '2' };

function jsonError(e) {
  return e;
}

export default [
  {
    id: 'json-studio', name: 'JSON Studio', category: 'JSON', tags: ['json'], featured: false,
    description: 'Format, validate, explore and convert JSON', keywords: 'json studio explorer convert yaml csv typescript tree',
    render(root, ctx) {
      const err = errorBox();
      const status = h('div.status');
      const body = h('div');
      let parsed;
      const pane = inputPane({ label: 'JSON', value: ctx.input ?? '', placeholder: 'Paste JSON…', rows: 10, oninput: debounce(update, 200), accept: '.json,application/json' });
      const view = segmented([['tree', 'Tree'], ['formatted', 'Formatted'], ['yaml', 'YAML'], ['csv', 'CSV'], ['ts', 'TypeScript'], ['stats', 'Stats']], { value: 'tree', onchange: render });
      function update() {
        const text = pane.get();
        if (!text.trim()) { parsed = undefined; err.clear(); status.textContent = ''; body.replaceChildren(); return; }
        try {
          parsed = J.parseJson(text);
          err.clear();
          status.className = 'status ok';
          status.textContent = `Valid JSON · ${new TextEncoder().encode(text).length.toLocaleString()} bytes`;
          render();
        } catch (e) {
          parsed = undefined;
          status.className = 'status bad';
          status.textContent = 'Invalid JSON';
          err.show(e.message, `${e.snippet ?? ''}${e.hint ? `\n${e.hint}` : ''}`);
          body.replaceChildren();
        }
      }
      function render() {
        if (parsed === undefined) return;
        const v = view.value;
        if (v === 'tree') {
          const tree = jsonTree(parsed);
          const search = input({ placeholder: 'Search keys and values…', oninput: debounce(() => tree.search(search.value), 150) });
          body.replaceChildren(options(search, button('Expand all', () => tree.expandAll(), { kind: 'ghost' }), button('Collapse all', () => tree.collapseAll(), { kind: 'ghost' })), tree);
        } else if (v === 'formatted') {
          const o = output({ rows: 16, filename: 'formatted.json', mime: 'application/json' });
          o.set(JSON.stringify(parsed, null, 2));
          body.replaceChildren(options(button('Minify input', () => pane.set(JSON.stringify(parsed)), { kind: 'ghost' }), button('Format input', () => pane.set(JSON.stringify(parsed, null, 2)), { kind: 'ghost' }), button('Sort keys', () => pane.set(JSON.stringify(J.sortJsonKeys(parsed), null, 2)), { kind: 'ghost' })), o);
        } else if (v === 'yaml') {
          const o = output({ rows: 16, filename: 'data.yaml', mime: 'application/yaml' });
          o.set(yaml.dump(parsed, { noRefs: true, lineWidth: 120 }));
          body.replaceChildren(o);
        } else if (v === 'csv') {
          const arr = Array.isArray(parsed) ? parsed : Array.isArray(Object.values(parsed ?? {}).find(Array.isArray)) ? Object.values(parsed).find(Array.isArray) : [parsed];
          const rows = arr.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? J.flattenJson(r) : { value: r }));
          const cols = J.tabularColumns(rows);
          const o = output({ rows: 12, filename: 'data.csv', mime: 'text/csv' });
          o.set(toCsv(rows, cols));
          body.replaceChildren(notice(`Converted ${rows.length} rows. Nested fields are flattened to dot paths.`), o);
        } else if (v === 'ts') {
          const o = output({ rows: 16, filename: 'types.ts', mime: 'text/typescript' });
          o.set(J.jsonToTypeScript(parsed));
          body.replaceChildren(o);
        } else {
          const stats = { objects: 0, arrays: 0, strings: 0, numbers: 0, booleans: 0, nulls: 0, maxDepth: 0, keys: 0 };
          (function walk(x, d) {
            stats.maxDepth = Math.max(stats.maxDepth, d);
            if (x === null) stats.nulls++;
            else if (Array.isArray(x)) { stats.arrays++; x.forEach((c) => walk(c, d + 1)); }
            else if (typeof x === 'object') { stats.objects++; stats.keys += Object.keys(x).length; Object.values(x).forEach((c) => walk(c, d + 1)); }
            else stats[`${typeof x}s`] = (stats[`${typeof x}s`] ?? 0) + 1;
          }(parsed, 0));
          body.replaceChildren(kvTable(Object.entries({ Objects: stats.objects, Arrays: stats.arrays, Keys: stats.keys, Strings: stats.strings, Numbers: stats.numbers, Booleans: stats.booleans, Nulls: stats.nulls, 'Max depth': stats.maxDepth, 'Minified size': `${JSON.stringify(parsed).length.toLocaleString()} bytes` }), { copyable: false }));
        }
      }
      root.append(pane, options(view, button('Sample', () => pane.set(JSON.stringify(JSON.parse(SAMPLE), null, 2)), { kind: 'ghost' })), status, err, body);
      update();
    },
  },
  {
    id: 'json-formatter', name: 'JSON Formatter', category: 'JSON', tags: ['json'], popular: true,
    description: 'Beautify or minify JSON with your indentation', keywords: 'json pretty print beautify format',
    render: transformTool({
      sample: SAMPLE, filename: 'formatted.json', mime: 'application/json', accept: '.json',
      options: [indentOption, { id: 'sort', label: 'Sort keys', type: 'checkbox' }, { id: 'minify', label: 'Minify', type: 'checkbox' }],
      run: (s, o) => (o.minify ? JSON.stringify(o.sort ? J.sortJsonKeys(J.parseJson(s)) : J.parseJson(s)) : J.formatJson(s, { indent: o.indent, sortKeys: o.sort })),
    }),
  },
  {
    id: 'json-validator', name: 'JSON Validator', category: 'JSON', tags: ['json'],
    description: 'Find syntax errors with exact line and column', keywords: 'json lint validate syntax error',
    render(root, ctx) {
      const result = h('div');
      const pane = inputPane({ label: 'JSON', value: ctx.input ?? '', rows: 14, placeholder: 'Paste JSON to validate…', oninput: debounce(check, 150), accept: '.json' });
      function check() {
        const text = pane.get();
        if (!text.trim()) { result.replaceChildren(); return; }
        try {
          const v = J.parseJson(text);
          const type = Array.isArray(v) ? `array of ${v.length}` : v === null ? 'null' : typeof v;
          result.replaceChildren(h('div.status.ok', `✓ Valid JSON (${type})`));
        } catch (e) {
          const lines = text.split('\n');
          const ctxLines = [];
          for (let i = Math.max(1, e.line - 2); i <= Math.min(lines.length, e.line + 2); i++) {
            ctxLines.push(h(`div.code-line${i === e.line ? '.bad' : ''}`, h('span.ln', String(i)), lines[i - 1]));
            if (i === e.line) ctxLines.push(h('div.code-line.caret', h('span.ln', ''), `${' '.repeat(Math.max(0, e.column - 1))}^`));
          }
          result.replaceChildren(h('div.status.bad', `✗ ${e.message}`), e.hint ? notice(e.hint, 'warn') : null, h('pre.code-context', ctxLines),
            button('Go to error', () => {
              const ta = pane.textarea;
              const offset = lines.slice(0, e.line - 1).reduce((a, l) => a + l.length + 1, 0) + e.column - 1;
              ta.focus();
              ta.setSelectionRange(offset, offset + 1);
            }, { kind: 'ghost' }));
        }
      }
      root.append(pane, options(button('Sample with error', () => pane.set('{\n  "name": "DevKit",\n  "tools": 134,\n  "tags": ["json", "dev",],\n}'), { kind: 'ghost' })), result);
      check();
    },
  },
  {
    id: 'json-viewer', name: 'JSON Viewer', category: 'JSON', tags: ['json'],
    description: 'Collapsible tree view for large documents', keywords: 'json tree viewer explorer collapse',
    render(root, ctx) {
      const err = errorBox();
      const holder = h('div');
      const search = input({ placeholder: 'Search…', oninput: debounce(() => holder.firstChild?.search?.(search.value), 150) });
      const pane = inputPane({ label: 'JSON', value: ctx.input ?? '', rows: 6, placeholder: 'Paste JSON…', oninput: debounce(update, 200), accept: '.json' });
      function update() {
        if (!pane.get().trim()) { holder.replaceChildren(); err.clear(); return; }
        try {
          holder.replaceChildren(jsonTree(J.parseJson(pane.get()), { expandDepth: 1 }));
          err.clear();
        } catch (e) { err.show(e.message); holder.replaceChildren(); }
      }
      root.append(pane, options(search, button('Expand all', () => holder.firstChild?.expandAll(), { kind: 'ghost' }), button('Collapse all', () => holder.firstChild?.collapseAll(), { kind: 'ghost' }), button('Sample', () => pane.set(SAMPLE), { kind: 'ghost' })), err, holder);
      update();
    },
  },
  {
    id: 'json-minifier', name: 'JSON Minifier', category: 'JSON', tags: ['json'],
    description: 'Remove whitespace and see the size saved', keywords: 'json minify compress whitespace',
    render: transformTool({
      sample: JSON.stringify(JSON.parse(SAMPLE), null, 4), filename: 'min.json', mime: 'application/json',
      run: (s) => { const r = J.minifyJson(s); return { output: r.output, meta: `${r.before.toLocaleString()} → ${r.after.toLocaleString()} bytes (−${r.percent.toFixed(1)}%)` }; },
    }),
  },
  {
    id: 'json-sort-keys', name: 'JSON Sort Keys', category: 'JSON', tags: ['json'],
    description: 'Alphabetize keys at every level', keywords: 'json sort keys alphabetical order canonical',
    render: transformTool({
      sample: '{"zeta":1,"alpha":{"delta":true,"beta":[{"y":1,"x":2}]},"Mid":null}', filename: 'sorted.json',
      options: [indentOption, { id: 'desc', label: 'Descending', type: 'checkbox' }, { id: 'shallow', label: 'Top level only', type: 'checkbox' }],
      run: (s, o) => JSON.stringify(J.sortJsonKeys(J.parseJson(s), { descending: o.desc, deep: !o.shallow }), null, o.indent === 'tab' ? '\t' : Number(o.indent)),
    }),
  },
  {
    id: 'json-flatten', name: 'JSON Flatten', category: 'JSON', tags: ['json'],
    description: 'Nested objects to dot-path keys', keywords: 'json flatten dot notation path keys',
    render: transformTool({
      sample: SAMPLE, filename: 'flat.json',
      options: [
        { id: 'sep', label: 'Separator', type: 'text', default: '.' },
        { id: 'arrays', label: 'Arrays', type: 'select', choices: [['index', 'a.0.b'], ['brackets', 'a[0].b'], ['keep', 'Keep arrays']], default: 'index' },
      ],
      run: (s, o) => JSON.stringify(J.flattenJson(J.parseJson(s), { separator: o.sep || '.', arrays: o.arrays }), null, 2),
    }),
  },
  {
    id: 'json-unflatten', name: 'JSON Unflatten', category: 'JSON', tags: ['json'],
    description: 'Dot-path keys back to nested JSON', keywords: 'json unflatten nest dot notation',
    render: transformTool({
      sample: '{\n  "user.name": "Ana",\n  "user.roles.0": "admin",\n  "user.roles.1": "dev",\n  "settings[theme]": "dark",\n  "items[0].id": 7\n}', filename: 'nested.json',
      options: [{ id: 'sep', label: 'Separator', type: 'text', default: '.' }],
      run: (s, o) => JSON.stringify(J.unflattenJson(J.parseJson(s.replace(/\[([^\]\d][^\]]*)\]/g, '.$1')), { separator: o.sep || '.' }), null, 2),
    }),
  },
  {
    id: 'json-escape', name: 'JSON Escape', category: 'JSON', tags: ['json', 'text'],
    description: 'Turn text into a JSON string literal', keywords: 'json escape stringify quotes newline',
    render: transformTool({
      sample: 'She said "hello"\n\tand left.\\ ✓',
      options: [{ id: 'quotes', label: 'Wrap in quotes', type: 'checkbox', default: true }],
      run: (s, o) => J.jsonEscape(s, o),
    }),
  },
  {
    id: 'json-unescape', name: 'JSON Unescape', category: 'JSON', tags: ['json', 'text'],
    description: 'Turn a JSON string literal back into text', keywords: 'json unescape parse string literal',
    render: transformTool({ sample: '"She said \\"hello\\"\\n\\tand left.\\\\ \\u2713"', run: J.jsonUnescape }),
  },
  {
    id: 'jsonpath-tester', name: 'JSONPath Tester', category: 'JSON', tags: ['json'],
    description: 'Query JSON with $.store.book[*].title and filters', keywords: 'jsonpath query filter select',
    render(root, ctx) {
      const err = errorBox();
      const out = output({ rows: 10, filename: 'result.json', label: 'Result' });
      const paths = h('div');
      const expr = input({ value: '$.store.book[?(@.price < 30)].title', mono: true, placeholder: '$.store.book[*].title', oninput: debounce(run, 150), label: 'JSONPath expression' });
      expr.classList.add('wide');
      const pane = inputPane({ label: 'JSON', value: ctx.input ?? SAMPLE, rows: 10, oninput: debounce(run, 200) });
      const examples = ['$.store.book[*].author', '$..price', '$.store.book[0,2].title', '$.store.book[-1:]', '$.store.book[?(@.isbn)]', "$.store.book[?(@.author =~ /martin/i)].title", '$.store.*', '$.store.book.length'];
      function run() {
        try {
          const nodes = J.jsonPath(J.parseJson(pane.get()), expr.value);
          out.set(JSON.stringify(nodes.map((n) => n.value), null, 2), `${nodes.length} match${nodes.length === 1 ? '' : 'es'}`);
          paths.replaceChildren(nodes.length ? dataTable([{ key: 'path', label: 'Path' }, { key: 'preview', label: 'Value' }], nodes.slice(0, 200).map((n) => ({ path: n.path, preview: JSON.stringify(n.value).slice(0, 80) }))) : '');
          err.clear();
        } catch (e) { err.show(e.message); out.set(''); paths.replaceChildren(); }
      }
      root.append(h('div.field', h('label', 'Expression'), expr), h('div.chips', examples.map((x) => h('button.chip.mono', { type: 'button', onclick: () => { expr.value = x; run(); } }, x))), err, h('div.split', pane, out), paths,
        notice('Supports $, .key, [\'key\'], [n], [-n], [a,b], [start:end:step], *, .. and filters with ==, !=, <, <=, >, >=, =~ /regex/, &&, ||.'));
      run();
    },
  },
  {
    id: 'json-to-typescript', name: 'JSON to TypeScript', category: 'JSON', tags: ['json'],
    description: 'Generate interfaces from a JSON sample', keywords: 'json typescript interface type generate',
    render: transformTool({
      sample: SAMPLE, filename: 'types.ts', mime: 'text/typescript',
      options: [
        { id: 'root', label: 'Root name', type: 'text', default: 'Root' },
        { id: 'type', label: 'Use type aliases', type: 'checkbox' },
        { id: 'ro', label: 'readonly', type: 'checkbox' },
      ],
      run: (s, o) => J.jsonToTypeScript(J.parseJson(s), { rootName: o.root || 'Root', useType: o.type, readonly: o.ro }),
    }),
  },
  {
    id: 'json-schema-generator', name: 'JSON Schema Generator', category: 'JSON', tags: ['json'],
    description: 'Infer a JSON Schema from sample data', keywords: 'json schema infer draft 2020-12 generate',
    render: transformTool({
      sample: '[{"id": 1, "email": "ana@example.com", "joined": "2024-05-01", "tags": ["a"], "score": 9.5},{"id": 2, "email": "li@example.com", "joined": "2024-06-12", "tags": [], "website": "https://li.dev"}]',
      filename: 'schema.json', mime: 'application/schema+json',
      options: [
        { id: 'title', label: 'Title', type: 'text', default: 'Root' },
        { id: 'required', label: 'Required fields', type: 'checkbox', default: true },
        { id: 'formats', label: 'Detect formats', type: 'checkbox', default: true },
      ],
      run: (s, o) => JSON.stringify(J.inferSchema(J.parseJson(s), { title: o.title || 'Root', required: o.required, formats: o.formats }), null, 2),
    }),
  },
  {
    id: 'json-diff', name: 'JSON Diff', category: 'JSON', tags: ['json'],
    description: 'Compare two JSON documents, key order ignored', keywords: 'json diff compare structural changes',
    render(root, ctx) {
      const err = errorBox();
      const result = h('div');
      const a = inputPane({ label: 'Original', value: ctx.input ?? '{"name":"DevKit","version":"1.0.0","tools":["json","jwt"],"config":{"theme":"light","beta":false}}', rows: 10, oninput: debounce(run, 200) });
      const b = inputPane({ label: 'Changed', value: '{"version":"1.1.0","name":"DevKit","tools":["json","jwt","regex"],"config":{"theme":"dark"},"license":"MIT"}', rows: 10, oninput: debounce(run, 200) });
      function run() {
        let x;
        let y;
        try { x = J.parseJson(a.get()); } catch (e) { err.show(`Original: ${e.message}`); result.replaceChildren(); return; }
        try { y = J.parseJson(b.get()); } catch (e) { err.show(`Changed: ${e.message}`); result.replaceChildren(); return; }
        err.clear();
        const changes = J.jsonDiff(x, y);
        const fmt = (v) => (v === undefined ? '' : JSON.stringify(v).slice(0, 120));
        const counts = ['added', 'removed', 'changed'].map((t) => `${changes.filter((c) => c.type === t).length} ${t}`).join(' · ');
        result.replaceChildren(
          h(`div.status.${changes.length ? 'warn' : 'ok'}`, changes.length ? counts : '✓ The documents are equivalent (key order ignored).'),
          changes.length ? dataTable([
            { key: 'type', label: 'Change', render: (r) => h(`span.badge.${r.type}`, r.type) },
            { key: 'path', label: 'Path' }, { key: 'from', label: 'Before', render: (r) => fmt(r.from) }, { key: 'to', label: 'After', render: (r) => fmt(r.to) },
          ], changes) : null,
          changes.length ? button('Copy as JSON', () => copyText(JSON.stringify(changes, null, 2)), { kind: 'ghost', iconName: 'copy' }) : null,
        );
      }
      root.append(h('div.split', a, b), err, result);
      run();
    },
  },
  {
    id: 'diff-checker', name: 'Diff Checker', category: 'Developer', tags: ['text', 'json'], featured: true,
    description: 'Compare text, JSON or code side by side', keywords: 'diff compare text code side by side changes unified patch',
    render(root, ctx) {
      const result = h('div');
      const a = inputPane({ label: 'Original', value: ctx.input ?? '.button {\n  color: red;\n  margin: 0;\n  padding: 8px 12px;\n}', rows: 10, oninput: debounce(run, 200) });
      const b = inputPane({ label: 'Changed', value: '.button {\n  color: ink;\n  margin: 0;\n  padding: 8px 16px;\n  border-radius: 6px;\n}', rows: 10, oninput: debounce(run, 200) });
      const viewSel = segmented([['split', 'Side by side'], ['unified', 'Unified'], ['patch', 'Patch']], { value: 'split', onchange: run });
      const ws = checkbox('Ignore whitespace', { onchange: run });
      const cs = checkbox('Ignore case', { onchange: run });
      const fmtJson = checkbox('Normalize JSON', { onchange: run });
      function run() {
        let left = a.get();
        let right = b.get();
        if (fmtJson.input.checked) {
          try { left = JSON.stringify(J.sortJsonKeys(JSON.parse(left)), null, 2); right = JSON.stringify(J.sortJsonKeys(JSON.parse(right)), null, 2); } catch { /* keep text */ }
        }
        const opts = { ignoreWhitespace: ws.input.checked, ignoreCase: cs.input.checked };
        const { rows, stats } = D.diffLines(left, right, opts);
        const summary = h(`div.status.${stats.added || stats.removed ? 'warn' : 'ok'}`, stats.added || stats.removed ? `+${stats.added} added · −${stats.removed} removed` : '✓ No differences');
        if (viewSel.value === 'patch') {
          const o = output({ rows: 14, filename: 'changes.diff', mime: 'text/x-diff', label: 'Unified patch' });
          o.set(D.unifiedDiff(left, right, opts));
          result.replaceChildren(summary, o);
          return;
        }
        const words = (ops, side) => ops.filter((op) => op.type === 'equal' || op.type === (side === 'left' ? 'delete' : 'insert'))
          .map((op) => (op.type === 'equal' ? op.a ?? op.b : h(`mark.${op.type === 'delete' ? 'del' : 'ins'}`, side === 'left' ? op.a : op.b)));
        if (viewSel.value === 'unified') {
          result.replaceChildren(summary, h('div.diff.unified', rows.map((r) => h(`div.dl.${r.type}`, h('span.ln', r.leftNo ?? ''), h('span.ln', r.rightNo ?? ''), h('span.sign', r.type === 'insert' ? '+' : r.type === 'delete' ? '−' : ' '), h('span.code', r.type === 'insert' ? r.right : r.left)))));
          return;
        }
        const sbs = D.sideBySide(rows);
        result.replaceChildren(summary, h('div.diff.split-view', sbs.map((r) => h(`div.dr.${r.type}`,
          h('span.ln', r.leftNo ?? ''), h(`span.code.left${r.left === undefined ? '.empty' : ''}`, r.words ? words(r.words, 'left') : r.left ?? ''),
          h('span.ln', r.rightNo ?? ''), h(`span.code.right${r.right === undefined ? '.empty' : ''}`, r.words ? words(r.words, 'right') : r.right ?? '')))));
      }
      root.append(h('div.split', a, b), options(viewSel, ws, cs, fmtJson, button('', () => { const t = a.get(); a.set(b.get()); b.set(t); }, { iconName: 'swap', title: 'Swap sides', kind: 'ghost' })), result);
      run();
    },
  },
  {
    id: 'yaml-formatter', name: 'YAML Formatter', category: 'Formatters', tags: ['yaml'],
    description: 'Validate and format YAML, convert to JSON', keywords: 'yaml yml format validate lint kubernetes',
    render: transformTool({
      sample: 'service:\n    name:   api\n    ports: [80, 443]\n    env:\n      - {name: MODE, value: prod}\n      - name: DEBUG\n        value: "false"\nreplicas: 3',
      filename: 'formatted.yaml', mime: 'application/yaml',
      options: [
        { id: 'indent', label: 'Indent', type: 'select', choices: [['2', '2'], ['4', '4']], default: '2' },
        { id: 'out', label: 'Output', type: 'select', choices: [['yaml', 'YAML'], ['json', 'JSON']], default: 'yaml' },
        { id: 'sort', label: 'Sort keys', type: 'checkbox' },
      ],
      run: (s, o) => {
        const docs = parseYamlDocs(s);
        if (o.out === 'json') return JSON.stringify(docs.length === 1 ? docs[0] : docs, null, Number(o.indent));
        return { output: docs.map((d) => yaml.dump(d, { indent: Number(o.indent), sortKeys: o.sort, noRefs: true, lineWidth: 120 })).join('---\n'), meta: `✓ Valid YAML${docs.length > 1 ? ` · ${docs.length} documents` : ''}` };
      },
    }),
  },
  {
    id: 'yaml-json', name: 'YAML ⇄ JSON', category: 'Formatters', tags: ['yaml', 'json'],
    description: 'Convert between YAML and JSON both ways', keywords: 'yaml json convert yml',
    render: transformTool({
      modes: [['y2j', 'YAML → JSON'], ['j2y', 'JSON → YAML']],
      sample: (m) => (m === 'y2j' ? 'name: DevKit\nversion: 1.0\nfeatures:\n  - json\n  - yaml\nowner:\n  name: Sagar\n  active: true' : SAMPLE),
      options: [{ id: 'indent', label: 'Indent', type: 'select', choices: [['2', '2'], ['4', '4']], default: '2' }],
      run: (s, o, m) => {
        if (m === 'y2j') { const docs = parseYamlDocs(s); return JSON.stringify(docs.length === 1 ? docs[0] : docs, null, Number(o.indent)); }
        return yaml.dump(J.parseJson(s), { indent: Number(o.indent), noRefs: true, lineWidth: 120 });
      },
    }),
  },
];

function parseYamlDocs(s) {
  try {
    return yaml.loadAll(s);
  } catch (e) {
    const err = new Error(e.reason ? `${e.reason} at line ${e.mark.line + 1}, column ${e.mark.column + 1}` : e.message);
    if (e.mark) Object.assign(err, { line: e.mark.line + 1, column: e.mark.column + 1, snippet: s.split('\n')[e.mark.line] });
    throw err;
  }
}

export { jsonError, select, tabs };

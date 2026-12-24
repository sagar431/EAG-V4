// SQL, CSV and mock-data tools.
import { h, debounce } from '../ui/dom.js';
import { inputPane, output, errorBox, options, input, button, select, dataTable, notice, field, textarea, segmented, checkbox } from '../ui/components.js';
import { transformTool } from '../ui/transform.js';
import * as DA from '../lib/data.js';
import { parseJson, jsonToTypeScript } from '../lib/json.js';
import { minifySql } from '../lib/markup.js';

const dialect = { id: 'dialect', label: 'Dialect', type: 'select', choices: DA.DIALECTS, default: 'PostgreSQL' };
const SAMPLE_CSV = 'id,name,email,signup_date,plan,mrr\n1,Ana Silva,ana@example.com,2024-05-01,pro,49.00\n2,Rohan Iyer,rohan@example.com,2024-06-12,free,0\n3,"O\'Brien, Liam",liam@example.com,2024-07-30,team,199.5';

const SQL_LANGS = [['sql', 'Standard SQL'], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['mariadb', 'MariaDB'], ['sqlite', 'SQLite'], ['transactsql', 'SQL Server (T-SQL)'], ['plsql', 'Oracle PL/SQL'], ['bigquery', 'BigQuery'], ['snowflake', 'Snowflake'], ['redshift', 'Redshift'], ['spark', 'Spark SQL'], ['trino', 'Trino / Presto'], ['db2', 'DB2'], ['hive', 'Hive'], ['n1ql', 'Couchbase N1QL'], ['duckdb', 'DuckDB'], ['clickhouse', 'ClickHouse']];

function mockTool(id, name, description, format) {
  return {
    id, name, category: 'Data', tags: format === 'csv' ? ['csv'] : format === 'json' ? ['json'] : [], description, popular: id === 'mock-data-generator',
    keywords: 'mock fake synthetic data generator test fixtures users orders',
    render(root) {
      const err = errorBox();
      const out = output({ rows: 14, label: 'Data', filename: () => `mock.${({ json: 'json', csv: 'csv', sql: 'sql', ts: 'ts' })[fmt.value]}` });
      const preview = h('div');
      const preset = select([['custom', 'Custom schema'], ...Object.keys(DA.PRESETS).map((k) => [k, k[0].toUpperCase() + k.slice(1)])], { value: 'users', onchange: () => { if (preset.value !== 'custom') schema.value = toLines(DA.PRESETS[preset.value]); run(); }, label: 'Dataset' });
      const schema = textarea({ rows: 8, value: toLines(DA.PRESETS.users), oninput: debounce(() => { preset.value = 'custom'; run(); }, 200), label: 'Schema' });
      const count = input({ type: 'number', value: '20', min: 1, max: 10000, oninput: debounce(() => run(), 150), label: 'Rows' });
      count.classList.add('narrow');
      const seed = input({ type: 'number', value: '42', oninput: debounce(() => run(), 150), label: 'Seed' });
      seed.classList.add('narrow');
      const fmt = select(format === 'any' ? [['json', 'JSON'], ['csv', 'CSV'], ['sql', 'SQL INSERT'], ['ts', 'TypeScript']] : [[format, format.toUpperCase()]], { value: format === 'any' ? 'json' : format, onchange: () => run(), label: 'Format' });
      const table = input({ value: 'users', placeholder: 'table', oninput: debounce(() => run(), 150), label: 'Table' });
      function toLines(s) { return Object.entries(s).map(([k, v]) => `${k}: ${v}`).join('\n'); }
      function run() {
        try {
          const rows = DA.generateRecords(DA.parseSchema(schema.value), Number(count.value) || 1, Number(seed.value) || 0);
          const cols = Object.keys(rows[0]);
          let text;
          if (fmt.value === 'csv') text = DA.toCsv(rows, cols);
          else if (fmt.value === 'sql') text = DA.insertStatements(table.value || 'mock_data', cols, rows, 'PostgreSQL', { inferTypes: false });
          else if (fmt.value === 'ts') text = `${jsonToTypeScript(rows[0], { rootName: 'Record' })}\n\nexport const data: Record[] = ${JSON.stringify(rows, null, 2)};`;
          else text = JSON.stringify(rows, null, 2);
          out.set(text, `${rows.length} rows`);
          preview.replaceChildren(h('details', h('summary', 'Preview table'), dataTable(cols, rows.slice(0, 20))));
          err.clear();
        } catch (e) { err.show(e.message); out.set(''); preview.replaceChildren(); }
      }
      root.append(options(preset, h('label.inline', h('span', 'Rows'), count), h('label.inline', h('span', 'Seed'), seed), fmt, format === 'any' ? h('label.inline', h('span', 'Table'), table) : null, button('New seed', () => { seed.value = String(Math.floor(Math.random() * 1e6)); run(); }, { kind: 'ghost', iconName: 'refresh' })),
        field('Schema (field: type)', schema, `Types: ${DA.FIELD_TYPES.join(', ')}. JSON objects with nested fields also work. The same seed always gives the same data.`), err, out, preview);
      run();
    },
  };
}

export default [
  {
    id: 'sql-formatter', name: 'SQL Formatter', category: 'SQL', tags: ['sql'], description: 'Format and highlight SQL for many dialects', keywords: 'sql format beautify pretty postgres mysql',
    render: transformTool({
      sample: "select u.id,u.name,count(o.id) as orders,sum(o.total) revenue from users u left join orders o on o.user_id=u.id and o.status in ('paid','shipped') where u.created_at>='2024-01-01' group by u.id,u.name having count(o.id)>2 order by revenue desc limit 50;",
      filename: 'query.sql', mime: 'application/sql',
      options: [
        { id: 'lang', label: 'Dialect', type: 'select', choices: SQL_LANGS, default: 'postgresql' },
        { id: 'case', label: 'Keywords', type: 'select', choices: [['upper', 'UPPER'], ['lower', 'lower'], ['preserve', 'Preserve']], default: 'upper' },
        { id: 'indent', label: 'Indent', type: 'select', choices: [['2', '2'], ['4', '4'], ['tab', 'Tab']], default: '2' },
        { id: 'style', label: 'Style', type: 'select', choices: [['standard', 'Standard'], ['tabularLeft', 'Tabular left'], ['tabularRight', 'Tabular right']], default: 'standard' },
      ],
      run: (s, o) => globalThis.sqlFormatter.format(s, { language: o.lang, keywordCase: o.case, tabWidth: o.indent === 'tab' ? 2 : Number(o.indent), useTabs: o.indent === 'tab', indentStyle: o.style, linesBetweenQueries: 2 }),
    }),
  },
  {
    id: 'sql-minifier', name: 'SQL Minifier', category: 'SQL', tags: ['sql'], description: 'Collapse SQL onto a single line', keywords: 'sql minify single line compact',
    render: transformTool({
      sample: "SELECT\n  id,\n  name -- display name\nFROM\n  users\nWHERE\n  bio = 'two  spaces kept'\n  /* active only */\n  AND active = TRUE;",
      options: [{ id: 'keep', label: 'Keep comments', type: 'checkbox' }],
      run: (s, o) => { const out = minifySql(s, { removeComments: !o.keep }); return { output: out, meta: `${s.length} → ${out.length} chars` }; },
    }),
  },
  {
    id: 'csv-to-sql', name: 'CSV to SQL INSERT', category: 'SQL', tags: ['csv', 'sql'], description: 'INSERT statements (and CREATE TABLE) from CSV', keywords: 'csv sql insert create table import',
    render: transformTool({
      sample: SAMPLE_CSV, filename: 'import.sql', mime: 'application/sql', accept: '.csv,.tsv,text/csv',
      options: [
        { id: 'table', label: 'Table', type: 'text', default: 'customers' }, dialect,
        { id: 'delim', label: 'Delimiter', type: 'select', choices: [['auto', 'Auto'], [',', 'Comma'], [';', 'Semicolon'], ['\\t', 'Tab'], ['|', 'Pipe']], default: 'auto' },
        { id: 'batch', label: 'Rows per INSERT', type: 'number', default: 100, min: 1 },
        { id: 'header', label: 'First row is header', type: 'checkbox', default: true },
        { id: 'create', label: 'CREATE TABLE', type: 'checkbox', default: true },
        { id: 'empty', label: 'Empty → NULL', type: 'checkbox', default: true },
      ],
      run: (s, o) => {
        const r = DA.csvToSql(s, { table: o.table || 'my_table', dialect: o.dialect, delimiter: o.delim, batchSize: o.batch, header: o.header, create: o.create, emptyAsNull: o.empty });
        return { output: r.sql, meta: `${r.rowCount} rows · ${r.columns.length} columns` };
      },
    }),
  },
  {
    id: 'json-to-sql', name: 'JSON to SQL INSERT', category: 'SQL', tags: ['json', 'sql'], description: 'INSERT statements from an array of JSON objects', keywords: 'json sql insert import',
    render: transformTool({
      sample: '[\n  {"id": 1, "sku": "PEN-01", "name": "Gel pen", "price": 1.5, "in_stock": true, "attrs": {"color": "blue"}},\n  {"id": 2, "sku": "NB-02", "name": "Notebook \'A5\'", "price": 4.25, "in_stock": false, "attrs": null}\n]',
      filename: 'import.sql', mime: 'application/sql', accept: '.json',
      options: [{ id: 'table', label: 'Table', type: 'text', default: 'products' }, dialect, { id: 'batch', label: 'Rows per INSERT', type: 'number', default: 100, min: 1 }, { id: 'create', label: 'CREATE TABLE', type: 'checkbox' }],
      run: (s, o) => { const r = DA.jsonToSql(parseJson(s), { table: o.table || 'my_table', dialect: o.dialect, batchSize: o.batch, create: o.create }); return { output: r.sql, meta: `${r.rowCount} rows` }; },
    }),
  },
  {
    id: 'sql-insert-generator', name: 'SQL INSERT Generator', category: 'SQL', tags: ['sql'], description: 'Batch INSERTs for PostgreSQL, MySQL, SQLite and SQL Server', keywords: 'sql insert generator batch spreadsheet paste',
    render(root) {
      const err = errorBox();
      const out = output({ rows: 12, label: 'SQL', filename: 'insert.sql', mime: 'application/sql' });
      const table = input({ value: 'events', label: 'Table', oninput: debounce(() => run(), 120) });
      const cols = input({ value: 'id, user_id, event, created_at', mono: true, label: 'Columns', oninput: debounce(() => run(), 120) });
      cols.classList.add('wide');
      const rows = textarea({ rows: 6, value: '1\t42\tlogin\t2025-01-05 10:00:00\n2\t42\tview_invoice\t2025-01-05 10:02:13\n3\t7\tlogout\t2025-01-05 11:15:00', label: 'Rows', oninput: debounce(() => run(), 150) });
      const d = select(DA.DIALECTS, { value: 'PostgreSQL', onchange: () => run(), label: 'Dialect' });
      const batch = input({ type: 'number', value: '500', min: 1, label: 'Batch size', oninput: debounce(() => run(), 150) });
      batch.classList.add('narrow');
      const conflict = select([['none', 'Plain INSERT'], ['ignore', 'Ignore duplicates']], { onchange: () => run(), label: 'On conflict' });
      const quote = checkbox('Quote all identifiers', { onchange: () => run() });
      function run() {
        try {
          const columns = cols.value.split(',').map((c) => c.trim()).filter(Boolean);
          const text = rows.value.replace(/\n+$/, '');
          const parsed = text ? DA.parseCsv(text, { delimiter: 'auto' }).rows : [];
          const data = parsed.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? ''])));
          if (parsed.some((r) => r.length !== columns.length)) err.show(`Some rows do not have ${columns.length} values. Missing values become NULL.`); else err.clear();
          out.set(data.length ? DA.insertStatements(table.value || 'my_table', columns, data, d.value, { batchSize: Number(batch.value), onConflict: conflict.value, quoteAll: quote.input.checked }) : '', `${data.length} rows`);
        } catch (e) { err.show(e.message); out.set(''); }
      }
      root.append(h('div.form-grid', field('Table', table), field('Columns (comma separated)', cols)), field('Rows', rows, 'Paste from a spreadsheet (tab separated) or CSV, one row per line.'), options(d, h('label.inline', h('span', 'Batch'), batch), conflict, quote), err, out);
      run();
    },
  },
  {
    id: 'sql-in-clause', name: 'SQL IN Clause Generator', category: 'SQL', tags: ['sql'], description: 'Turn a list of values into IN (…)', keywords: 'sql in clause list values where',
    render: transformTool({
      sample: 'INV-1001\nINV-1002\nINV-1003\nINV-1002\nO\'Hara-7', rows: 6,
      options: [
        { id: 'column', label: 'Column', type: 'text', default: 'invoice_id' },
        { id: 'quote', label: 'Quote values', type: 'select', choices: [['auto', 'Auto'], ['always', 'Always'], ['never', 'Never (numbers)']], default: 'auto' },
        { id: 'unique', label: 'Remove duplicates', type: 'checkbox', default: true },
        { id: 'perLine', label: 'Values per line (0 = one line)', type: 'number', default: 0, min: 0 },
        { id: 'chunk', label: 'Split every N (Oracle: 1000)', type: 'number', default: 0, min: 0 },
      ],
      run: (s, o) => { const r = DA.inClause(s, o); return { output: `WHERE ${r.sql}`, meta: `${r.count} values` }; },
    }),
  },
  mockTool('mock-data-generator', 'Mock Data Generator', 'Synthetic users, orders and more, JSON, CSV, SQL or TypeScript', 'any'),
  mockTool('mock-json-generator', 'Mock JSON Generator', 'Synthetic JSON records from a schema', 'json'),
  mockTool('mock-csv-generator', 'Mock CSV Generator', 'Synthetic CSV datasets from a schema', 'csv'),
];

export { segmented, notice, inputPane };

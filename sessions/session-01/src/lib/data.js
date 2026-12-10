// CSV parsing, SQL generation and synthetic (mock) data.

// ---------- CSV ----------

export function detectDelimiter(text) {
  const sample = text.split('\n').slice(0, 10).join('\n');
  const candidates = [',', '\t', ';', '|'];
  let best = ',';
  let bestScore = -1;
  for (const d of candidates) {
    const counts = sample.split('\n').filter(Boolean).map((l) => l.split(d).length - 1);
    if (!counts.length || counts[0] === 0) continue;
    const consistent = counts.filter((c) => c === counts[0]).length;
    const score = consistent * 10 + counts[0];
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}

/** RFC 4180 CSV parser with quoted fields, escaped quotes and embedded newlines. */
export function parseCsv(text, { delimiter = 'auto' } = {}) {
  const d = delimiter === 'auto' ? detectDelimiter(text) : delimiter === '\\t' ? '\t' : delimiter;
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const src = text.replace(/^\uFEFF/, '');
  while (i < src.length) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { inQuotes = true; i++; continue; }
    if (c === d) { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (inQuotes) throw new Error('A quoted field is not closed.');
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return { rows: rows.filter((r) => !(r.length === 1 && r[0] === '')), delimiter: d };
}

export function toCsv(rows, columns, { delimiter = ',' } = {}) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /["\n\r]/.test(s) || s.includes(delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map(esc).join(delimiter), ...rows.map((r) => columns.map((c) => esc(r[c])).join(delimiter))].join('\n');
}

// ---------- SQL ----------

export const DIALECTS = ['PostgreSQL', 'MySQL', 'SQLite', 'SQL Server'];

export function quoteIdent(name, dialect) {
  if (dialect === 'MySQL') return `\`${name.replace(/`/g, '``')}\``;
  if (dialect === 'SQL Server') return `[${name.replace(/]/g, ']]')}]`;
  return `"${name.replace(/"/g, '""')}"`;
}

const needsQuote = (name) => !/^[a-z_][a-z0-9_]*$/.test(name) || RESERVED.has(name.toUpperCase());
const RESERVED = new Set('SELECT FROM WHERE TABLE ORDER GROUP BY USER KEY INDEX DEFAULT CHECK PRIMARY FOREIGN REFERENCES LIMIT OFFSET JOIN ON AS AND OR NOT NULL IS IN VALUES INSERT UPDATE DELETE CREATE DROP ALTER DESC ASC TO COLUMN ROW ROWS'.split(' '));
export const ident = (name, dialect, always = false) => (always || needsQuote(name) ? quoteIdent(name, dialect) : name);

export function sqlLiteral(v, dialect, { emptyAsNull = true, inferTypes = true } = {}) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return dialect === 'SQL Server' || dialect === 'SQLite' ? (v ? '1' : '0') : v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'object') return sqlLiteral(JSON.stringify(v), dialect, { inferTypes: false });
  const s = String(v);
  if (emptyAsNull && s === '') return 'NULL';
  if (inferTypes) {
    if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && s.length < 16) return s;
    if (/^(true|false)$/i.test(s)) return sqlLiteral(s.toLowerCase() === 'true', dialect);
    if (/^null$/i.test(s)) return 'NULL';
  }
  const esc = s.replace(/'/g, "''");
  const backslashed = dialect === 'MySQL' ? esc.replace(/\\/g, '\\\\') : esc;
  return dialect === 'SQL Server' && /[^\x00-\x7f]/.test(s) ? `N'${backslashed}'` : `'${backslashed}'`;
}

export function inferColumnType(values, dialect) {
  const vals = values.filter((v) => v !== '' && v !== null && v !== undefined);
  const T = {
    int: { PostgreSQL: 'INTEGER', MySQL: 'INT', SQLite: 'INTEGER', 'SQL Server': 'INT' },
    big: { PostgreSQL: 'BIGINT', MySQL: 'BIGINT', SQLite: 'INTEGER', 'SQL Server': 'BIGINT' },
    dec: { PostgreSQL: 'NUMERIC', MySQL: 'DECIMAL(18,6)', SQLite: 'REAL', 'SQL Server': 'DECIMAL(18,6)' },
    bool: { PostgreSQL: 'BOOLEAN', MySQL: 'BOOLEAN', SQLite: 'INTEGER', 'SQL Server': 'BIT' },
    date: { PostgreSQL: 'DATE', MySQL: 'DATE', SQLite: 'TEXT', 'SQL Server': 'DATE' },
    ts: { PostgreSQL: 'TIMESTAMPTZ', MySQL: 'DATETIME', SQLite: 'TEXT', 'SQL Server': 'DATETIME2' },
    json: { PostgreSQL: 'JSONB', MySQL: 'JSON', SQLite: 'TEXT', 'SQL Server': 'NVARCHAR(MAX)' },
  };
  if (!vals.length) return dialect === 'SQL Server' ? 'NVARCHAR(255)' : dialect === 'SQLite' ? 'TEXT' : 'VARCHAR(255)';
  const all = (re) => vals.every((v) => re.test(String(v)));
  if (vals.every((v) => typeof v === 'boolean') || all(/^(true|false)$/i)) return T.bool[dialect];
  if (vals.every((v) => typeof v === 'object')) return T.json[dialect];
  if (all(/^-?\d+$/)) return vals.some((v) => Math.abs(Number(v)) > 2147483647) ? T.big[dialect] : T.int[dialect];
  if (all(/^-?\d+(\.\d+)?$/)) return T.dec[dialect];
  if (all(/^\d{4}-\d{2}-\d{2}$/)) return T.date[dialect];
  if (all(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/)) return T.ts[dialect];
  const max = Math.max(...vals.map((v) => String(v).length));
  if (dialect === 'SQLite') return 'TEXT';
  if (dialect === 'PostgreSQL' && max > 255) return 'TEXT';
  const len = max <= 50 ? 50 : max <= 255 ? 255 : 'MAX';
  if (dialect === 'SQL Server') return `NVARCHAR(${len})`;
  return len === 'MAX' ? 'TEXT' : `VARCHAR(${len})`;
}

export function createTable(table, columns, rows, dialect, { quoteAll = false } = {}) {
  const defs = columns.map((c) => `  ${ident(c, dialect, quoteAll)} ${inferColumnType(rows.map((r) => r[c]), dialect)}`);
  return `CREATE TABLE ${ident(table, dialect, quoteAll)} (\n${defs.join(',\n')}\n);`;
}

export function insertStatements(table, columns, rows, dialect, { batchSize = 100, quoteAll = false, emptyAsNull = true, inferTypes = true, onConflict = 'none' } = {}) {
  if (!columns.length) throw new Error('No columns found.');
  const t = ident(table || 'my_table', dialect, quoteAll);
  const cols = columns.map((c) => ident(c, dialect, quoteAll)).join(', ');
  const out = [];
  const size = Math.max(1, Number(batchSize) || 1);
  const verb = onConflict === 'ignore' ? (dialect === 'MySQL' ? 'INSERT IGNORE' : dialect === 'SQLite' ? 'INSERT OR IGNORE' : 'INSERT') : 'INSERT';
  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size);
    const values = chunk.map((r) => `  (${columns.map((c) => sqlLiteral(r[c], dialect, { emptyAsNull, inferTypes })).join(', ')})`);
    let stmt = `${verb} INTO ${t} (${cols}) VALUES\n${values.join(',\n')}`;
    if (onConflict === 'ignore' && dialect === 'PostgreSQL') stmt += '\nON CONFLICT DO NOTHING';
    out.push(`${stmt};`);
  }
  if (dialect === 'SQL Server' && size > 1000) out.unshift('-- Note: SQL Server allows at most 1000 rows per VALUES list.');
  return out.join('\n\n');
}

export function csvToSql(text, { table = 'my_table', dialect = 'PostgreSQL', header = true, delimiter = 'auto', create = true, ...opts } = {}) {
  const { rows } = parseCsv(text, { delimiter });
  if (!rows.length) throw new Error('The CSV is empty.');
  const width = Math.max(...rows.map((r) => r.length));
  let columns = header ? rows[0].map((c, i) => c.trim() || `column_${i + 1}`) : Array.from({ length: width }, (_, i) => `column_${i + 1}`);
  columns = dedupe(columns.map(sanitizeColumn));
  const data = (header ? rows.slice(1) : rows).map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? ''])));
  const parts = [];
  if (create) parts.push(createTable(table, columns, data, dialect, opts));
  if (data.length) parts.push(insertStatements(table, columns, data, dialect, opts));
  return { sql: parts.join('\n\n'), rowCount: data.length, columns };
}

export function jsonToSql(value, { table = 'my_table', dialect = 'PostgreSQL', create = false, ...opts } = {}) {
  const arr = Array.isArray(value) ? value : [value];
  if (!arr.length || !arr.every((x) => x && typeof x === 'object' && !Array.isArray(x))) throw new Error('Input must be a JSON object or an array of objects.');
  const columns = [];
  for (const r of arr) for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);
  const parts = [];
  if (create) parts.push(createTable(table, columns, arr, dialect, opts));
  parts.push(insertStatements(table, columns, arr, dialect, { ...opts, inferTypes: false }));
  return { sql: parts.join('\n\n'), rowCount: arr.length, columns };
}

const sanitizeColumn = (c) => c.trim().replace(/\s+/g, '_').replace(/[^\w]/g, '_').replace(/^(\d)/, '_$1').toLowerCase() || 'column';
function dedupe(cols) {
  const seen = new Map();
  return cols.map((c) => {
    const n = seen.get(c) ?? 0;
    seen.set(c, n + 1);
    return n ? `${c}_${n + 1}` : c;
  });
}

export function inClause(text, { column = '', quote = 'auto', unique = true, perLine = 0, dialect = 'PostgreSQL', chunk = 0 } = {}) {
  let values = text.split(/[\n,;\t]+/).map((v) => v.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  if (unique) values = [...new Set(values)];
  if (!values.length) throw new Error('Enter at least one value.');
  const numeric = quote === 'auto' ? values.every((v) => /^-?\d+(\.\d+)?$/.test(v)) : quote === 'never';
  const lits = values.map((v) => (numeric ? v : `'${v.replace(/'/g, "''")}'`));
  const fmt = (list) => {
    if (perLine > 0) {
      const lines = [];
      for (let i = 0; i < list.length; i += perLine) lines.push(`  ${list.slice(i, i + perLine).join(', ')}`);
      return `(\n${lines.join(',\n')}\n)`;
    }
    return `(${list.join(', ')})`;
  };
  const col = column ? `${ident(column, dialect)} ` : '';
  const max = chunk > 0 ? chunk : dialect === 'SQL Server' ? 0 : 0;
  if (max && lits.length > max) {
    const groups = [];
    for (let i = 0; i < lits.length; i += max) groups.push(`${col}IN ${fmt(lits.slice(i, i + max))}`);
    return { sql: groups.join('\n   OR '), count: values.length };
  }
  return { sql: `${col}IN ${fmt(lits)}`, count: values.length };
}

// ---------- Mock data ----------

/** Small seedable PRNG (mulberry32) so datasets can be reproduced. */
export function rng(seed) {
  let a = seed >>> 0 || Math.floor(Math.random() * 2 ** 32);
  const next = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    int: (min, max) => Math.floor(next() * (max - min + 1)) + min,
    float: (min, max, dp = 2) => Number((next() * (max - min) + min).toFixed(dp)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    bool: (p = 0.5) => next() < p,
    hex: (n) => Array.from({ length: n }, () => Math.floor(next() * 16).toString(16)).join(''),
  };
  r.uuid = () => `${r.hex(8)}-${r.hex(4)}-4${r.hex(3)}-${r.pick(['8', '9', 'a', 'b'])}${r.hex(3)}-${r.hex(12)}`;
  r.date = (fromYear = 2020, toYear = 2025) => {
    const start = Date.UTC(fromYear, 0, 1);
    const end = Date.UTC(toYear, 11, 31);
    return new Date(start + next() * (end - start));
  };
  return r;
}

const FIRST = ['Aarav', 'Priya', 'Liam', 'Olivia', 'Noah', 'Emma', 'Arjun', 'Ananya', 'Mateo', 'Sofia', 'Kenji', 'Yuki', 'Omar', 'Layla', 'Lucas', 'Mia', 'Ethan', 'Isha', 'Diego', 'Chloe', 'Rohan', 'Sara', 'Leo', 'Zara', 'Kabir', 'Amara', 'Hiro', 'Nina', 'Ravi', 'Elena'];
const LAST = ['Sharma', 'Patel', 'Smith', 'Johnson', 'Garcia', 'Müller', 'Rossi', 'Tanaka', 'Kim', 'Nguyen', 'Khan', 'Silva', 'Brown', 'Lee', 'Martin', 'Iyer', 'Reddy', 'Wilson', 'Lopez', 'Chen', 'Singh', 'Fernandez', 'Novak', 'Haddad', 'Okafor'];
const CITIES = [['Bengaluru', 'IN', 'Karnataka'], ['Mumbai', 'IN', 'Maharashtra'], ['Delhi', 'IN', 'Delhi'], ['San Francisco', 'US', 'California'], ['New York', 'US', 'New York'], ['Austin', 'US', 'Texas'], ['London', 'GB', 'England'], ['Berlin', 'DE', 'Berlin'], ['Paris', 'FR', 'Île-de-France'], ['Tokyo', 'JP', 'Tokyo'], ['Singapore', 'SG', 'Singapore'], ['Sydney', 'AU', 'New South Wales'], ['Toronto', 'CA', 'Ontario'], ['São Paulo', 'BR', 'São Paulo']];
const STREETS = ['MG Road', 'Main Street', 'Oak Avenue', 'Park Lane', 'Station Road', 'High Street', 'Maple Drive', 'Lake View Road', 'Church Street', 'Market Street'];
const DOMAINS = ['example.com', 'example.org', 'example.net', 'mail.test', 'corp.example'];
const COMPANY_A = ['Acme', 'Globex', 'Initech', 'Umbrella', 'Stark', 'Wayne', 'Hooli', 'Vandelay', 'Soylent', 'Tyrell', 'Cyberdyne', 'Wonka', 'Nimbus', 'Zenith', 'Quantum'];
const COMPANY_B = ['Labs', 'Systems', 'Industries', 'Technologies', 'Solutions', 'Analytics', 'Dynamics', 'Networks', 'Holdings', 'Software'];
const PRODUCTS = ['Wireless Mouse', 'Mechanical Keyboard', 'USB-C Hub', '27" Monitor', 'Noise-Cancelling Headphones', 'Laptop Stand', 'Webcam 1080p', 'Portable SSD 1TB', 'Smart Watch', 'Desk Lamp', 'Ergonomic Chair', 'Bluetooth Speaker', 'Phone Case', 'Charging Cable', 'Backpack'];
const CATEGORIES = ['Electronics', 'Accessories', 'Furniture', 'Audio', 'Storage', 'Wearables', 'Office'];
const JOBS = ['Software Engineer', 'Product Manager', 'Data Scientist', 'Designer', 'DevOps Engineer', 'QA Engineer', 'Support Specialist', 'Sales Executive', 'Marketing Manager', 'Engineering Manager'];
const WORDS = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat'.split(' ');
const STATUSES = ['pending', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded'];
const TICKET_STATUSES = ['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

const slugName = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '.');

/** Value generators usable in schemas, e.g. "email", "int:1:100", "pick:a|b|c". */
export function makeField(r, spec, ctx = {}) {
  const [type, ...args] = spec.split(':');
  const person = ctx.person ??= { first: r.pick(FIRST), last: r.pick(LAST) };
  switch (type) {
    case 'id': return (ctx.index ?? 0) + 1;
    case 'uuid': return r.uuid();
    case 'firstName': return person.first;
    case 'lastName': return person.last;
    case 'fullName': case 'name': return `${person.first} ${person.last}`;
    case 'email': return `${slugName(person.first)}.${slugName(person.last)}${r.int(1, 99)}@${r.pick(DOMAINS)}`;
    case 'username': return `${slugName(person.first)}_${r.int(10, 9999)}`;
    case 'phone': return `+${r.pick(['91', '1', '44', '49'])} ${r.int(70000, 99999)} ${r.int(10000, 99999)}`;
    case 'age': return r.int(18, 80);
    case 'int': return r.int(Number(args[0] ?? 0), Number(args[1] ?? 1000));
    case 'float': return r.float(Number(args[0] ?? 0), Number(args[1] ?? 1000), Number(args[2] ?? 2));
    case 'price': return r.float(Number(args[0] ?? 1), Number(args[1] ?? 5000), 2);
    case 'bool': case 'boolean': return r.bool();
    case 'date': return r.date(Number(args[0] ?? 2020), Number(args[1] ?? 2025)).toISOString().slice(0, 10);
    case 'datetime': case 'timestamp': return r.date(Number(args[0] ?? 2020), Number(args[1] ?? 2025)).toISOString().replace(/\.\d{3}Z$/, 'Z');
    case 'city': return (ctx.city ??= r.pick(CITIES))[0];
    case 'country': return (ctx.city ??= r.pick(CITIES))[1];
    case 'state': return (ctx.city ??= r.pick(CITIES))[2];
    case 'street': return `${r.int(1, 999)} ${r.pick(STREETS)}`;
    case 'zip': return String(r.int(100000, 999999));
    case 'company': return `${r.pick(COMPANY_A)} ${r.pick(COMPANY_B)}`;
    case 'jobTitle': return r.pick(JOBS);
    case 'product': return r.pick(PRODUCTS);
    case 'category': return r.pick(CATEGORIES);
    case 'currency': return r.pick(CURRENCIES);
    case 'status': return r.pick(STATUSES);
    case 'word': return r.pick(WORDS);
    case 'sentence': {
      const n = r.int(6, 14);
      const s = Array.from({ length: n }, () => r.pick(WORDS)).join(' ');
      return `${s[0].toUpperCase()}${s.slice(1)}.`;
    }
    case 'paragraph': return Array.from({ length: r.int(3, 5) }, () => makeField(r, 'sentence', ctx)).join(' ');
    case 'url': return `https://${r.pick(DOMAINS)}/${r.pick(WORDS)}/${r.int(1, 999)}`;
    case 'ipv4': return `${r.int(1, 223)}.${r.int(0, 255)}.${r.int(0, 255)}.${r.int(1, 254)}`;
    case 'color': return `#${r.hex(6)}`;
    case 'latitude': return r.float(-90, 90, 6);
    case 'longitude': return r.float(-180, 180, 6);
    case 'pick': return r.pick((args.join(':') || 'a|b').split('|'));
    case 'const': return args.join(':');
    case 'null': return null;
    default: throw new Error(`Unknown field type "${type}".`);
  }
}

export const FIELD_TYPES = ['id', 'uuid', 'firstName', 'lastName', 'fullName', 'email', 'username', 'phone', 'age', 'int:min:max', 'float:min:max:dp', 'price:min:max', 'bool', 'date:fromYear:toYear', 'datetime', 'city', 'state', 'country', 'street', 'zip', 'company', 'jobTitle', 'product', 'category', 'currency', 'status', 'word', 'sentence', 'paragraph', 'url', 'ipv4', 'color', 'latitude', 'longitude', 'pick:a|b|c', 'const:value', 'null'];

export const PRESETS = {
  users: { id: 'id', uuid: 'uuid', first_name: 'firstName', last_name: 'lastName', email: 'email', phone: 'phone', age: 'age', city: 'city', country: 'country', job_title: 'jobTitle', is_active: 'bool', created_at: 'datetime' },
  customers: { customer_id: 'id', name: 'fullName', email: 'email', company: 'company', phone: 'phone', street: 'street', city: 'city', state: 'state', country: 'country', zip: 'zip', since: 'date:2018:2025' },
  orders: { order_id: 'id', customer_id: 'int:1:500', product: 'product', quantity: 'int:1:5', unit_price: 'price:5:2500', currency: 'currency', status: 'status', ordered_at: 'datetime:2024:2025' },
  products: { sku: 'uuid', name: 'product', category: 'category', price: 'price:5:2500', stock: 'int:0:500', rating: 'float:1:5:1', active: 'bool' },
  invoices: { invoice_id: 'id', customer_id: 'int:1:500', amount: 'price:50:50000', currency: 'currency', status: 'pick:draft|sent|paid|overdue|void', issued_on: 'date:2024:2025', due_on: 'date:2025:2025' },
  tickets: { ticket_id: 'id', customer_email: 'email', subject: 'sentence', status: `pick:${TICKET_STATUSES.join('|')}`, priority: `pick:${PRIORITIES.join('|')}`, created_at: 'datetime:2024:2025' },
  companies: { id: 'id', name: 'company', website: 'url', employees: 'int:5:20000', city: 'city', country: 'country', founded: 'int:1950:2024' },
};

export function generateRecords(schema, count, seed = 0) {
  const r = rng(seed);
  const entries = Object.entries(schema);
  if (!entries.length) throw new Error('The schema has no fields.');
  const n = Math.min(Math.max(1, count), 10000);
  return Array.from({ length: n }, (_, index) => {
    const ctx = { index };
    const row = {};
    for (const [k, spec] of entries) {
      if (spec && typeof spec === 'object' && !Array.isArray(spec)) {
        row[k] = generateRecords(spec, 1, r.int(1, 2 ** 31))[0];
      } else if (Array.isArray(spec)) {
        row[k] = r.pick(spec);
      } else row[k] = makeField(r, String(spec), ctx);
    }
    return row;
  });
}

/** Parse "name: type" lines into a schema object. JSON objects are accepted as well. */
export function parseSchema(text) {
  const t = text.trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const schema = {};
  for (const line of t.split('\n')) {
    const l = line.trim();
    if (!l || l.startsWith('#')) continue;
    const m = l.match(/^([\w$.-]+)\s*[:=]\s*(.+)$/);
    if (!m) throw new Error(`Cannot read the line "${l}". Use "field: type".`);
    schema[m[1]] = m[2].trim();
  }
  return schema;
}

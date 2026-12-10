// JSON tools: parse with precise errors, format, transform, query, infer types.

export function locate(text, offset) {
  let line = 1;
  let col = 1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') { line++; col = 1; } else col++;
  }
  return { line, column: col };
}

/** Parse JSON and report the exact line and column of a syntax error. */
export function parseJson(text) {
  if (!text.trim()) throw Object.assign(new Error('Input is empty.'), { line: 1, column: 1 });
  try {
    return JSON.parse(text);
  } catch (err) {
    const msg = String(err.message);
    let offset = null;
    const pos = msg.match(/position (\d+)/);
    const lc = msg.match(/line (\d+) column (\d+)/);
    if (pos) offset = Number(pos[1]);
    let where;
    if (lc) where = { line: Number(lc[1]), column: Number(lc[2]) };
    else if (offset !== null) where = locate(text, offset);
    else where = locate(text, text.length);
    const clean = msg.replace(/^JSON\.parse: /, '').replace(/ in JSON at position \d+.*$/s, '').replace(/\s*\(line \d+ column \d+\)$/, '');
    const lines = text.split('\n');
    const snippet = lines[where.line - 1] ?? '';
    const e = new Error(`${clean} at line ${where.line}, column ${where.column}.`);
    Object.assign(e, where, { snippet, hint: jsonHint(text) });
    throw e;
  }
}

function jsonHint(text) {
  if (/,\s*[}\]]/.test(text)) return 'Trailing commas are not allowed in JSON.';
  if (/(^|[{,\s])'[^']*'\s*:/.test(text)) return 'JSON keys and strings must use double quotes.';
  if (/[{,]\s*[A-Za-z_$][\w$]*\s*:/.test(text)) return 'Object keys must be quoted, for example {"name": 1}.';
  if (/\/\/|\/\*/.test(text)) return 'Comments are not allowed in JSON.';
  if (/\b(undefined|NaN|Infinity)\b/.test(text)) return 'undefined, NaN and Infinity are not valid JSON values.';
  return '';
}

export function formatJson(text, { indent = 2, sortKeys = false } = {}) {
  let value = parseJson(text);
  if (sortKeys) value = sortJsonKeys(value);
  const space = indent === 'tab' ? '\t' : Number(indent);
  return JSON.stringify(value, null, space);
}

export function minifyJson(text) {
  const out = JSON.stringify(parseJson(text));
  const before = new TextEncoder().encode(text).length;
  const after = new TextEncoder().encode(out).length;
  return { output: out, before, after, saved: before - after, percent: before ? ((before - after) / before) * 100 : 0 };
}

export function sortJsonKeys(value, { descending = false, deep = true } = {}) {
  if (Array.isArray(value)) return deep ? value.map((v) => sortJsonKeys(v, { descending, deep })) : value;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort((a, b) => a.localeCompare(b));
    if (descending) keys.reverse();
    const out = {};
    for (const k of keys) out[k] = deep ? sortJsonKeys(value[k], { descending, deep }) : value[k];
    return out;
  }
  return value;
}

export function flattenJson(value, { separator = '.', arrays = 'index' } = {}) {
  const out = {};
  const walk = (v, path) => {
    const isObj = v && typeof v === 'object';
    if (isObj && Array.isArray(v) && arrays === 'keep') { out[path] = v; return; }
    if (isObj && Object.keys(v).length) {
      for (const [k, child] of Object.entries(v)) {
        const key = Array.isArray(v) && arrays === 'brackets'
          ? `${path}[${k}]`
          : path ? `${path}${separator}${k}` : k;
        walk(child, key);
      }
    } else if (path) out[path] = v;
    else if (!isObj) out[''] = v;
  };
  walk(value, '');
  return out;
}

export function unflattenJson(obj, { separator = '.' } = {}) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Input must be a flat JSON object.');
  const root = {};
  const esc = separator.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [flatKey, value] of Object.entries(obj)) {
    const parts = flatKey.replace(/\[(\d+)\]/g, `${separator}$1`).split(new RegExp(esc)).filter((p) => p !== '');
    let node = root;
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      if (last) { node[part] = value; return; }
      if (node[part] === undefined || typeof node[part] !== 'object') {
        node[part] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      }
      node = node[part];
    });
  }
  const fixArrays = (v) => {
    if (Array.isArray(v)) return v.map(fixArrays);
    if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      if (keys.length && keys.every((k, i) => k === String(i))) return keys.map((k) => fixArrays(v[k]));
      for (const k of keys) v[k] = fixArrays(v[k]);
    }
    return v;
  };
  return fixArrays(root);
}

export const jsonEscape = (s, { quotes = true } = {}) => {
  const out = JSON.stringify(s);
  return quotes ? out : out.slice(1, -1);
};

export function jsonUnescape(s) {
  const t = s.trim();
  const quoted = /^".*"$/s.test(t) ? t : `"${t.replace(/(?<!\\)"/g, '\\"')}"`;
  try {
    const v = JSON.parse(quoted);
    if (typeof v !== 'string') throw new Error('not a string');
    return v;
  } catch {
    throw new Error('Input is not a valid JSON string literal. Check for invalid escape sequences.');
  }
}

// ---- JSONPath (Goessner syntax subset with filters) ----

function tokenizePath(path) {
  const p = path.trim();
  if (!p.startsWith('$')) throw new Error('JSONPath expressions must start with $.');
  const tokens = [];
  let i = 1;
  while (i < p.length) {
    if (p.startsWith('..', i)) {
      i += 2;
      if (p[i] === '[') { tokens.push({ type: 'descend' }); continue; }
      const m = p.slice(i).match(/^(\*|[\w$-]+)/);
      if (!m) throw new Error(`Expected a name after ".." at position ${i}.`);
      tokens.push({ type: 'descend' }, m[1] === '*' ? { type: 'wildcard' } : { type: 'name', name: m[1] });
      i += m[1].length;
    } else if (p[i] === '.') {
      i++;
      const m = p.slice(i).match(/^(\*|[\w$-]+)/);
      if (!m) throw new Error(`Expected a name after "." at position ${i}.`);
      tokens.push(m[1] === '*' ? { type: 'wildcard' } : { type: 'name', name: m[1] });
      i += m[1].length;
    } else if (p[i] === '[') {
      let depth = 0;
      let j = i;
      let inStr = null;
      for (; j < p.length; j++) {
        const c = p[j];
        if (inStr) { if (c === inStr && p[j - 1] !== '\\') inStr = null; continue; }
        if (c === '"' || c === "'") inStr = c;
        else if (c === '[') depth++;
        else if (c === ']') { depth--; if (depth === 0) break; }
      }
      if (j >= p.length) throw new Error('Unclosed "[" in JSONPath.');
      tokens.push(parseBracket(p.slice(i + 1, j).trim()));
      i = j + 1;
    } else {
      throw new Error(`Unexpected character "${p[i]}" at position ${i}.`);
    }
  }
  return tokens;
}

function parseBracket(inner) {
  if (inner === '*') return { type: 'wildcard' };
  if (inner.startsWith('?')) {
    const expr = inner.slice(1).trim().replace(/^\(|\)$/g, '');
    return { type: 'filter', expr };
  }
  const slice = inner.match(/^(-?\d*)\s*:\s*(-?\d*)\s*(?::\s*(-?\d+))?$/);
  if (slice) {
    return { type: 'slice', start: slice[1] === '' ? null : Number(slice[1]), end: slice[2] === '' ? null : Number(slice[2]), step: slice[3] ? Number(slice[3]) : 1 };
  }
  const parts = inner.split(/\s*,\s*(?=(?:[^'"]*['"][^'"]*['"])*[^'"]*$)/);
  const keys = parts.map((part) => {
    const q = part.match(/^(['"])(.*)\1$/s);
    if (q) return q[2];
    if (/^-?\d+$/.test(part)) return Number(part);
    throw new Error(`Unsupported bracket expression [${inner}].`);
  });
  return { type: 'union', keys };
}

function getPathValue(obj, path) {
  // path like @.price or @.author.name or @['x']
  const rest = path.replace(/^@/, '');
  if (!rest) return obj;
  const parts = rest.match(/\.[\w$-]+|\[['"][^'"]+['"]\]|\[\d+\]/g) ?? [];
  let cur = obj;
  for (const part of parts) {
    if (cur == null) return undefined;
    const key = part.startsWith('.') ? part.slice(1) : part.slice(1, -1).replace(/^['"]|['"]$/g, '');
    cur = cur[key];
  }
  return cur;
}

function evalFilter(expr, item, root) {
  const orParts = splitLogical(expr, '||');
  if (orParts.length > 1) return orParts.some((p) => evalFilter(p, item, root));
  const andParts = splitLogical(expr, '&&');
  if (andParts.length > 1) return andParts.every((p) => evalFilter(p, item, root));
  let e = expr.trim();
  if (e.startsWith('(') && e.endsWith(')')) return evalFilter(e.slice(1, -1), item, root);
  let negate = false;
  if (e.startsWith('!')) { negate = true; e = e.slice(1).trim(); }
  const m = e.match(/^(@[^\s=!<>~]*|\$[^\s=!<>~]*)\s*(==|!=|<=|>=|<|>|=~)\s*(.+)$/);
  let result;
  if (!m) {
    const v = e.startsWith('$') ? getPathValue(root, e.replace(/^\$/, '@')) : getPathValue(item, e);
    result = v !== undefined && v !== null && v !== false;
  } else {
    const left = m[1].startsWith('$') ? getPathValue(root, m[1].replace(/^\$/, '@')) : getPathValue(item, m[1]);
    const rhsRaw = m[3].trim();
    if (m[2] === '=~') {
      const rm = rhsRaw.match(/^\/(.*)\/([a-z]*)$/);
      if (!rm) throw new Error('=~ requires a /regex/ on the right.');
      result = typeof left === 'string' && new RegExp(rm[1], rm[2]).test(left);
    } else {
      let right;
      if (/^(['"]).*\1$/.test(rhsRaw)) right = rhsRaw.slice(1, -1);
      else if (rhsRaw.startsWith('@')) right = getPathValue(item, rhsRaw);
      else if (rhsRaw.startsWith('$')) right = getPathValue(root, rhsRaw.replace(/^\$/, '@'));
      else right = JSON.parse(rhsRaw);
      switch (m[2]) {
        case '==': result = left === right; break;
        case '!=': result = left !== right; break;
        case '<': result = left < right; break;
        case '>': result = left > right; break;
        case '<=': result = left <= right; break;
        default: result = left >= right;
      }
    }
  }
  return negate ? !result : result;
}

function splitLogical(expr, op) {
  const parts = [];
  let depth = 0;
  let inStr = null;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (inStr) { if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'") inStr = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0 && expr.startsWith(op, i)) { parts.push(expr.slice(start, i)); start = i + op.length; i++; }
  }
  parts.push(expr.slice(start));
  return parts;
}

const fmtKey = (k) => (typeof k === 'number' ? `[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `['${k}']`);

export function jsonPath(root, path) {
  const tokens = tokenizePath(path);
  let nodes = [{ value: root, path: '$' }];
  const children = (n) => {
    const v = n.value;
    if (Array.isArray(v)) return v.map((c, i) => ({ value: c, path: n.path + fmtKey(i) }));
    if (v && typeof v === 'object') return Object.entries(v).map(([k, c]) => ({ value: c, path: n.path + fmtKey(k) }));
    return [];
  };
  const descendants = (n) => {
    const out = [n];
    for (const c of children(n)) out.push(...descendants(c));
    return out;
  };
  for (const t of tokens) {
    const next = [];
    if (t.type === 'descend') { nodes.forEach((n) => next.push(...descendants(n))); nodes = next; continue; }
    for (const n of nodes) {
      const v = n.value;
      if (t.type === 'name') {
        if (v && typeof v === 'object' && !Array.isArray(v) && Object.hasOwn(v, t.name)) next.push({ value: v[t.name], path: n.path + fmtKey(t.name) });
        else if (Array.isArray(v) && t.name === 'length') next.push({ value: v.length, path: `${n.path}.length` });
      } else if (t.type === 'wildcard') next.push(...children(n));
      else if (t.type === 'union') {
        for (const k of t.keys) {
          if (Array.isArray(v) && typeof k === 'number') {
            const idx = k < 0 ? v.length + k : k;
            if (idx >= 0 && idx < v.length) next.push({ value: v[idx], path: n.path + fmtKey(idx) });
          } else if (v && typeof v === 'object' && Object.hasOwn(v, k)) next.push({ value: v[k], path: n.path + fmtKey(k) });
        }
      } else if (t.type === 'slice' && Array.isArray(v)) {
        const len = v.length;
        const norm = (x, d) => (x === null ? d : x < 0 ? Math.max(len + x, 0) : Math.min(x, len));
        const step = t.step || 1;
        if (step > 0) for (let i = norm(t.start, 0); i < norm(t.end, len); i += step) next.push({ value: v[i], path: n.path + fmtKey(i) });
        else for (let i = t.start === null ? len - 1 : norm(t.start, len - 1); i > (t.end === null ? -1 : norm(t.end, -1)); i += step) next.push({ value: v[i], path: n.path + fmtKey(i) });
      } else if (t.type === 'filter') {
        for (const c of children(n)) if (evalFilter(t.expr, c.value, root)) next.push(c);
      }
    }
    nodes = next;
  }
  return nodes;
}

// ---- Type inference ----

const isIdent = (k) => /^[A-Za-z_$][\w$]*$/.test(k);
const pascal = (s) => (s.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toUpperCase()) || 'Item').replace(/^(\d)/, '_$1');

function singular(name) {
  if (/ies$/i.test(name)) return name.replace(/ies$/i, 'y');
  if (/(ss|us)$/i.test(name)) return name;
  if (/s$/i.test(name)) return name.slice(0, -1);
  return `${name}Item`;
}

export function jsonToTypeScript(value, { rootName = 'Root', useType = false, optionalNull = true, readonly = false } = {}) {
  const decls = [];
  const seen = new Map();
  const used = new Set();
  const uniqueName = (base) => {
    let name = pascal(base);
    let i = 2;
    while (used.has(name)) name = `${pascal(base)}${i++}`;
    used.add(name);
    return name;
  };
  const merge = (objs) => {
    const keys = new Map();
    for (const o of objs) for (const k of Object.keys(o)) if (!keys.has(k)) keys.set(k, []);
    for (const [k, arr] of keys) for (const o of objs) arr.push(Object.hasOwn(o, k) ? o[k] : undefined);
    return keys;
  };
  const typeOf = (vals, hint) => {
    const types = new Set();
    const objs = [];
    const arrays = [];
    let optional = false;
    for (const v of vals) {
      if (v === undefined) optional = true;
      else if (v === null) types.add('null');
      else if (Array.isArray(v)) arrays.push(v);
      else if (typeof v === 'object') objs.push(v);
      else types.add(typeof v);
    }
    if (objs.length) types.add(declare(objs, hint));
    if (arrays.length) {
      const items = arrays.flat();
      const inner = items.length ? typeOf(items, singular(hint)).type : 'unknown';
      types.add(/[|&]/.test(inner) ? `(${inner})[]` : `${inner}[]`);
    }
    return { type: [...types].join(' | ') || 'unknown', optional };
  };
  const declare = (objs, hint) => {
    const keys = merge(objs);
    const sig = [...keys.keys()].sort().join(',');
    if (seen.has(sig) && sig) return seen.get(sig);
    const name = uniqueName(hint);
    seen.set(sig, name);
    const lines = [];
    for (const [k, vals] of keys) {
      const { type, optional } = typeOf(vals, k);
      const opt = optional || (optionalNull && type === 'null') ? '?' : '';
      lines.push(`  ${readonly ? 'readonly ' : ''}${isIdent(k) ? k : JSON.stringify(k)}${opt}: ${type};`);
    }
    decls.push(useType
      ? `export type ${name} = {\n${lines.join('\n')}\n};`
      : `export interface ${name} {\n${lines.join('\n')}\n}`);
    return name;
  };
  const { type } = typeOf([value], rootName);
  if (!(value && typeof value === 'object' && !Array.isArray(value))) decls.push(`export type ${pascal(rootName)} = ${type};`);
  else if (pascal(rootName) !== type) decls.push(`export type ${pascal(rootName)} = ${type};`);
  return decls.join('\n\n');
}

export function inferSchema(value, { title = 'Root', required = true, formats = true } = {}) {
  const fmt = (s) => {
    if (!formats) return undefined;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)) return 'date-time';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return 'date';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'email';
    if (/^https?:\/\/\S+$/.test(s)) return 'uri';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return 'uuid';
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(s)) return 'ipv4';
    return undefined;
  };
  const schemaFor = (vals) => {
    const kinds = new Map();
    for (const v of vals) {
      const k = v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
      if (!kinds.has(k)) kinds.set(k, []);
      kinds.get(k).push(v);
    }
    if (kinds.has('integer') && kinds.has('number')) { kinds.get('number').push(...kinds.get('integer')); kinds.delete('integer'); }
    const variants = [...kinds.entries()].map(([k, vs]) => {
      if (k === 'object') {
        const props = {};
        const allKeys = [...new Set(vs.flatMap(Object.keys))];
        for (const key of allKeys) props[key] = schemaFor(vs.filter((o) => Object.hasOwn(o, key)).map((o) => o[key]));
        const s = { type: 'object', properties: props };
        if (required) {
          const req = allKeys.filter((key) => vs.every((o) => Object.hasOwn(o, key)));
          if (req.length) s.required = req;
        }
        return s;
      }
      if (k === 'array') {
        const items = vs.flat();
        return items.length ? { type: 'array', items: schemaFor(items) } : { type: 'array' };
      }
      if (k === 'string') {
        const f = [...new Set(vs.map(fmt))];
        return f.length === 1 && f[0] ? { type: 'string', format: f[0] } : { type: 'string' };
      }
      return { type: k };
    });
    if (variants.length === 1) return variants[0];
    if (variants.every((v) => Object.keys(v).length === 1)) return { type: variants.map((v) => v.type) };
    return { anyOf: variants };
  };
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', title, ...schemaFor([value]) };
}

// ---- Structural JSON diff ----

export function jsonDiff(a, b, path = '$') {
  const changes = [];
  const typeName = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  const walk = (x, y, p) => {
    const tx = typeName(x);
    const ty = typeName(y);
    if (tx !== ty) { changes.push({ type: 'changed', path: p, from: x, to: y }); return; }
    if (tx === 'object') {
      const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
      for (const k of [...keys].sort()) {
        const cp = p + fmtKey(k);
        if (!Object.hasOwn(y, k)) changes.push({ type: 'removed', path: cp, from: x[k] });
        else if (!Object.hasOwn(x, k)) changes.push({ type: 'added', path: cp, to: y[k] });
        else walk(x[k], y[k], cp);
      }
    } else if (tx === 'array') {
      const n = Math.max(x.length, y.length);
      for (let i = 0; i < n; i++) {
        const cp = p + fmtKey(i);
        if (i >= y.length) changes.push({ type: 'removed', path: cp, from: x[i] });
        else if (i >= x.length) changes.push({ type: 'added', path: cp, to: y[i] });
        else walk(x[i], y[i], cp);
      }
    } else if (x !== y) changes.push({ type: 'changed', path: p, from: x, to: y });
  };
  walk(a, b, path);
  return changes;
}

/** Infer a column list from an array of objects. */
export function tabularColumns(rows) {
  const cols = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  return cols;
}

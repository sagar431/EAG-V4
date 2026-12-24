// Myers O(ND) diff over arbitrary token arrays, with line and word helpers.

export function diffTokens(a, b, eq = (x, y) => x === y) {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const offset = max;
  const v = new Int32Array(2 * max + 2).fill(-1);
  v[offset + 1] = 0;
  const trace = [];
  let found = false;
  for (let d = 0; d <= max && !found; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) x = v[offset + k + 1];
      else x = v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && eq(a[x], b[y])) { x++; y++; }
      v[offset + k] = x;
      if (x >= n && y >= m) { found = true; break; }
    }
  }
  // Backtrack.
  const ops = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0 && (x > 0 || y > 0); d--) {
    const vv = trace[d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && vv[offset + k - 1] < vv[offset + k + 1])) prevK = k + 1;
    else prevK = k - 1;
    const prevX = vv[offset + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push({ type: 'equal', a: a[x - 1], b: b[y - 1] }); x--; y--; }
    if (d > 0) {
      if (x === prevX) { ops.push({ type: 'insert', b: b[y - 1] }); y--; }
      else { ops.push({ type: 'delete', a: a[x - 1] }); x--; }
    }
  }
  return ops.reverse();
}

export function diffLines(left, right, { ignoreWhitespace = false, ignoreCase = false } = {}) {
  const norm = (s) => {
    let t = s;
    if (ignoreWhitespace) t = t.replace(/\s+/g, ' ').trim();
    if (ignoreCase) t = t.toLowerCase();
    return t;
  };
  const a = left.split('\n');
  const b = right.split('\n');
  const ops = diffTokens(a, b, (x, y) => norm(x) === norm(y));
  let la = 0;
  let lb = 0;
  const rows = ops.map((op) => {
    if (op.type === 'equal') return { type: 'equal', left: op.a, right: op.b, leftNo: ++la, rightNo: ++lb };
    if (op.type === 'delete') return { type: 'delete', left: op.a, leftNo: ++la };
    return { type: 'insert', right: op.b, rightNo: ++lb };
  });
  const stats = { added: rows.filter((r) => r.type === 'insert').length, removed: rows.filter((r) => r.type === 'delete').length };
  return { rows, stats };
}

/** Pair adjacent deletions and insertions into side-by-side rows with word-level highlights. */
export function sideBySide(rows) {
  const out = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].type === 'equal') { out.push({ ...rows[i] }); i++; continue; }
    const dels = [];
    const ins = [];
    while (i < rows.length && rows[i].type !== 'equal') {
      (rows[i].type === 'delete' ? dels : ins).push(rows[i]);
      i++;
    }
    const n = Math.max(dels.length, ins.length);
    for (let j = 0; j < n; j++) {
      const d = dels[j];
      const s = ins[j];
      const row = { type: d && s ? 'change' : d ? 'delete' : 'insert', left: d?.left, right: s?.right, leftNo: d?.leftNo, rightNo: s?.rightNo };
      if (d && s) row.words = diffWords(d.left, s.right);
      out.push(row);
    }
  }
  return out;
}

export function diffWords(a, b) {
  const tok = (s) => s.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
  return diffTokens(tok(a), tok(b));
}

export function unifiedDiff(left, right, { context = 3, leftName = 'original', rightName = 'modified', ...opts } = {}) {
  const { rows } = diffLines(left, right, opts);
  if (!rows.some((r) => r.type !== 'equal')) return '';
  const lines = [`--- ${leftName}`, `+++ ${rightName}`];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].type === 'equal') { i++; continue; }
    let start = Math.max(0, i - context);
    let end = i;
    while (end < rows.length) {
      if (rows[end].type !== 'equal') { end++; continue; }
      let run = 0;
      while (end + run < rows.length && rows[end + run].type === 'equal') run++;
      if (end + run >= rows.length || run > context * 2) { end = Math.min(rows.length, end + context); break; }
      end += run;
    }
    const hunk = rows.slice(start, end);
    const aStart = hunk.find((r) => r.leftNo)?.leftNo ?? 0;
    const bStart = hunk.find((r) => r.rightNo)?.rightNo ?? 0;
    const aLen = hunk.filter((r) => r.type !== 'insert').length;
    const bLen = hunk.filter((r) => r.type !== 'delete').length;
    lines.push(`@@ -${aStart},${aLen} +${bStart},${bLen} @@`);
    for (const r of hunk) {
      if (r.type === 'equal') lines.push(` ${r.left}`);
      else if (r.type === 'delete') lines.push(`-${r.left}`);
      else lines.push(`+${r.right}`);
    }
    i = end;
    start = end;
  }
  return lines.join('\n');
}

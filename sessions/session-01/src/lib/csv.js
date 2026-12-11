export function columnStats(rows, index) {
  const unique = new Set();
  let empty = 0,
    sum = 0,
    min = Infinity,
    max = -Infinity,
    numeric = true;
  for (const row of rows) {
    const s = String(row[index] ?? '').trim();
    if (!s) {
      empty++;
      continue;
    }
    unique.add(s);
    const n = Number(s);
    if (!Number.isFinite(n)) {
      numeric = false;
      continue;
    }
    sum += n;
    min = Math.min(min, n);
    max = Math.max(max, n);
  }
  const count = rows.length - empty,
    type = count ? (numeric ? 'Number' : 'Text') : 'Empty';
  return { type, empty, unique: unique.size, ...(type === 'Number' ? { min, max, mean: sum / count } : {}) };
}
export function aggregate(rows, x, y, operation) {
  const groups = new Map();
  for (const r of rows) {
    const key = r[x] ?? '',
      value = Number(r[y]);
    if (operation !== 'Count' && (!String(r[y] ?? '').trim() || !Number.isFinite(value))) continue;
    const g = groups.get(key) || { sum: 0, count: 0 };
    g.count++;
    g.sum += value;
    groups.set(key, g);
  }
  return [...groups].map(([label, g]) => [
    label,
    operation === 'Count' ? g.count : operation === 'Average' ? g.sum / g.count : g.sum,
  ]);
}

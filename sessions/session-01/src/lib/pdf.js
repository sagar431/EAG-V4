export function pageRanges(text, total) {
  if (!Number.isInteger(total) || total < 1) throw new Error('Document has no pages.');
  return text.split(',').map((token) => {
    const m = /^(\d+)(?:\s*-\s*(\d*))?$/.exec(token.trim());
    if (!m) throw new Error('Use page numbers or ranges such as 1-3, 5, 8-.');
    const first = Number(m[1]),
      last = m[2] === undefined ? first : m[2] === '' ? total : Number(m[2]);
    if (first < 1 || last > total || last < first) throw new Error('Page range is outside the document.');
    return Array.from({ length: last - first + 1 }, (_, i) => first - 1 + i);
  });
}

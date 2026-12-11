import { h, download, debounce, copyText } from '../ui/dom.js';
import { fileDrop, kvTable, inputPane } from '../ui/components.js';
import { workspace, canvasBlob, loadImage, saveBlob } from '../ui/workspace.js';
import { parseCsv, toCsv } from '../lib/data.js';
import { aggregate, columnStats } from '../lib/csv.js';
const sample = 'Month,Revenue\nJan,42\nFeb,64\nMar,51\nApr,85';
function chart(series, type) {
  const ns = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, text) {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const svg = el('svg', {
    xmlns: ns,
    viewBox: '0 0 640 340',
    width: 640,
    height: 340,
    role: 'img',
    'aria-label': type + ' chart',
  });
  svg.append(el('rect', { width: 640, height: 340, fill: '#ffffff' }));
  const colors = ['#286785', '#bf6646', '#499a89', '#865e94', '#bd8936', '#566da4'];
  if (!series.length) throw new Error('No numeric data matches the selected columns.');
  if (series.length > 300) throw new Error('Choose a column with 300 or fewer groups.');
  const lo = Math.min(0, ...series.map((x) => x[1])),
    hi = Math.max(0, ...series.map((x) => x[1])),
    y = (v) => 286 - ((v - lo) / (hi - lo || 1)) * 245;
  const labels = (x, yy, v) => el('text', { x, y: yy, 'font-size': 12, fill: '#303849', 'text-anchor': 'middle' }, v);
  if (type === 'Pie') {
    if (series.some(([, v]) => v < 0)) throw new Error('Pie values must be non-negative.');
    const total = series.reduce((s, p) => s + p[1], 0);
    if (!total) throw new Error('Pie needs a positive total.');
    let a = -Math.PI / 2;
    series.forEach(([label, v], i) => {
      const end = a + (2 * Math.PI * v) / total,
        color = colors[i % colors.length];
      const shape =
        v === total
          ? el('circle', { cx: 190, cy: 165, r: 125, fill: color })
          : el('path', {
              d:
                'M190 165 L' +
                (190 + 125 * Math.cos(a)) +
                ' ' +
                (165 + 125 * Math.sin(a)) +
                ' A125 125 0 ' +
                (end - a > Math.PI ? 1 : 0) +
                ' 1 ' +
                (190 + 125 * Math.cos(end)) +
                ' ' +
                (165 + 125 * Math.sin(end)) +
                ' Z',
              fill: color,
            });
      shape.append(el('title', {}, label + ' ' + v));
      svg.append(shape);
      if (i < 14)
        svg.append(
          el('text', { x: 350, y: 30 + i * 21, fill: color }, label + ' · ' + ((v / total) * 100).toFixed(1) + '%')
        );
      a = end;
    });
    return svg;
  }
  const width = 550 / series.length,
    points = [],
    xs = series.map((p) => Number(p[0])),
    minX = Math.min(...xs),
    maxX = Math.max(...xs);
  svg.append(
    el('line', { x1: 50, x2: 610, y1: y(0), y2: y(0), stroke: '#888' }),
    labels(27, 42, hi.toPrecision(3)),
    labels(27, 286, lo.toPrecision(3))
  );
  series.forEach(([label, value], i) => {
    const x = type === 'Scatter' ? 55 + ((xs[i] - minX) / (maxX - minX || 1)) * 540 : 52 + (i + 0.5) * width;
    const yy = y(value),
      shape = ['Bar', 'Histogram'].includes(type)
        ? el('rect', {
            x: x - width * 0.41,
            width: width * 0.82,
            y: Math.min(y(0), yy),
            height: Math.max(1, Math.abs(y(0) - yy)),
            fill: colors[0],
          })
        : el('circle', { cx: x, cy: yy, r: 4, fill: colors[0] });
    points.push(x + ',' + yy);
    shape.append(el('title', {}, label + ' · ' + value));
    svg.append(shape);
    if (i % Math.ceil(series.length / 8) === 0) svg.append(labels(x, 312, String(label).slice(0, 14)));
  });
  if (type === 'Line')
    svg.append(el('polyline', { points: points.join(' '), fill: 'none', stroke: colors[0], 'stroke-width': 2 }));
  return svg;
}
function render(root, ctx, charts) {
  const w = workspace(root);
  let headers = [],
    rows = [],
    shown = [],
    svg;
  const pane = inputPane({ value: ctx.input ?? sample, label: 'CSV / TSV', rows: 4, allowFile: false });
  w.controls.prepend(pane);
  const column = w.choice(charts ? 'X column' : 'Column', []),
    other = charts ? w.choice('Y column', []) : null;
  const search = charts ? null : w.entry('Search all columns'),
    filter = charts ? null : w.entry('Filter selected column');
  const kind = charts ? w.choice('Chart', ['Bar', 'Line', 'Scatter', 'Histogram', 'Pie']) : null,
    op = charts ? w.choice('Aggregate', ['Sum', 'Count', 'Average']) : null;
  const rename = charts ? null : w.entry('New column name');
  const stats = h('div'),
    scroll = h('div.csv-scroll'),
    table = h('table.data'),
    body = h('tbody'),
    head = h('thead');
  if (!charts) {
    table.append(head, body);
    scroll.append(table);
    w.result.append(stats, scroll);
  }
  function tableWindow() {
    const start = Math.max(0, Math.floor(scroll.scrollTop / 30) - 3),
      end = Math.min(start + 22, shown.length);
    const spacer = (n) =>
      h('tr', h('td', { colSpan: headers.length, style: { height: n * 30 + 'px', padding: 0, border: 0 } }));
    body.replaceChildren(
      spacer(start),
      ...shown.slice(start, end).map((r) =>
        h(
          'tr',
          headers.map((_, i) => h('td', { title: r[i] ?? '' }, r[i] ?? ''))
        )
      ),
      spacer(Math.max(0, shown.length - end))
    );
  }
  scroll.onscroll = tableWindow;
  function update() {
    if (!headers.length) return;
    if (charts) {
      svg = null;
      w.result.replaceChildren();
      let series = aggregate(rows, +column.value, +other.value, op.value);
      if (kind.value === 'Scatter') series = series.filter(([k]) => String(k).trim() && Number.isFinite(Number(k)));
      if (kind.value === 'Histogram') {
        const nums = rows
          .map((r) => r[+column.value])
          .filter((s) => s?.trim() && Number.isFinite(+s))
          .map(Number);
        if (!nums.length) throw new Error('Select a numeric X column.');
        const min = nums.reduce((a, b) => Math.min(a, b), Infinity),
          max = nums.reduce((a, b) => Math.max(a, b), -Infinity),
          step = (max - min) / 10 || 1,
          bins = Array(10).fill(0);
        for (const n of nums) bins[Math.min(9, Math.floor((n - min) / step))]++;
        series = bins.map((n, i) => [Number((min + i * step).toPrecision(4)), n]);
      }
      svg = chart(series, kind.value);
      w.result.append(svg);
      return;
    }
    const q = search.value.toLowerCase(),
      f = filter.value.toLowerCase(),
      idx = +column.value;
    shown = rows.filter(
      (r) => (!q || r.some((v) => v.toLowerCase().includes(q))) && (!f || (r[idx] ?? '').toLowerCase().includes(f))
    );
    w.status.textContent = shown.length + ' of ' + rows.length + ' rows';
    stats.replaceChildren(kvTable(Object.entries(columnStats(shown, idx)), { copyable: false }));
    head.replaceChildren(
      h(
        'tr',
        headers.map((c) => h('th', c))
      )
    );
    scroll.scrollTop = 0;
    tableWindow();
  }
  function columns() {
    for (const el of [column, other].filter(Boolean))
      el.replaceChildren(...headers.map((key, i) => h('option', { value: i }, key)));
    if (other && headers.length > 1) other.value = '1';
  }
  function applyRows(parsed) {
    if (!parsed.length) throw new Error('Enter a header and at least one row.');
    headers = parsed[0];
    rows = parsed.slice(1);
    columns();
    update();
  }
  let reader;
  function cancelRead() {
    reader?.terminate();
    reader = null;
  }
  ctx.signal?.addEventListener('abort', cancelRead, { once: true });
  function load(source) {
    cancelRead();
    if (typeof source === 'string' && source.length < 65536) {
      applyRows(parseCsv(source).rows);
      return;
    }
    w.status.textContent = 'Reading table…';
    reader = new Worker(new URL('./csv-worker.js', import.meta.url), { type: 'module' });
    reader.onmessage = w.safe(({ data }) => {
      cancelRead();
      if (data.error) throw new Error(data.error);
      applyRows(data.rows);
    });
    reader.onerror = (e) => {
      cancelRead();
      w.error.show(e.message);
    };
    reader.postMessage(source);
  }
  const open = w.safe(([file]) => {
    pane.textarea.value = '';
    load(file);
  });
  w.controls.prepend(fileDrop({ label: 'Open CSV or TSV', accept: '.csv,.tsv,text/csv', onfiles: open }));
  w.action('Load table', () => load(pane.get()));
  w.action('Cancel read', () => {
    if (!reader) return;
    cancelRead();
    w.status.textContent = 'Read cancelled';
  });
  if (charts) {
    for (const el of [column, other, kind, op]) el.onchange = w.safe(update);
    function blob() {
      if (!svg) throw new Error('Create a chart first.');
      return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
    }
    w.action('Download SVG', () => saveBlob(blob(), 'chart.svg'));
    w.action('Download PNG', async () => {
      const img = await loadImage(blob()),
        c = h('canvas', { width: 640, height: 340 });
      c.getContext('2d').drawImage(img, 0, 0);
      saveBlob(await canvasBlob(c), 'chart.png');
    });
  } else {
    search.oninput = filter.oninput = debounce(w.safe(update));
    column.onchange = w.safe(update);
    const collator = new Intl.Collator(undefined, { numeric: true });
    for (const [name, dir] of [
      ['Sort ascending', 1],
      ['Sort descending', -1],
    ])
      w.action(name, () => {
        const i = +column.value;
        rows.sort((a, b) => dir * collator.compare(a[i] ?? '', b[i] ?? ''));
        update();
      });
    w.action('Trim', () => {
      rows = rows.map((r) => r.map((v) => v.trim()));
      update();
    });
    w.action('Remove duplicates', () => {
      const seen = new Set();
      rows = rows.filter((r) => {
        const k = JSON.stringify(r);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      update();
    });
    w.action('Rename column', () => {
      if (!rename.value.trim() || headers.includes(rename.value)) throw new Error('Choose a unique, nonempty name.');
      headers[+column.value] = rename.value;
      columns();
      update();
    });
    w.action('Delete column', () => {
      if (headers.length < 2) throw new Error('Keep at least one column.');
      const i = +column.value;
      headers.splice(i, 1);
      for (const r of rows) r.splice(i, 1);
      columns();
      update();
    });
    function objects() {
      if (new Set(headers).size !== headers.length) throw new Error('Rename duplicate headers before export.');
      return shown.map((r) => Object.fromEntries(headers.map((k, i) => [k, r[i] ?? ''])));
    }
    w.action('Download CSV', () => download(toCsv(objects(), headers), 'table.csv', 'text/csv'));
    w.action('Copy CSV', () => copyText(toCsv(objects(), headers)));
    w.action('Download JSON', () => download(JSON.stringify(objects(), null, 2), 'table.json', 'application/json'));
  }
  w.safe(load)(pane.get());
  if (ctx.files) open(ctx.files);
}
export default ['CSV Studio', 'CSV Charts'].map((name, i) => ({
  id: i ? 'csv-charts' : 'csv-studio',
  name,
  category: 'Data',
  tags: ['csv'],
  description: i ? 'Plot data and export SVG or PNG.' : 'Explore, clean and export tabular files.',
  render: (r, c) => render(r, c, i),
}));

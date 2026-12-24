import { h, download, copyText } from '../ui/dom.js';
import { workspace, canvasBlob, loadImage, saveBlob } from '../ui/workspace.js';
import { kvTable } from '../ui/components.js';
import { units, convertUnits } from '../lib/units.js';

function converter(root) {
  const w = workspace(root),
    family = w.choice('Category', Object.keys(units)),
    from = w.choice('From unit', []),
    amount = w.entry('Value', 1, 'number', { step: 'any' });
  function update() {
    w.result.replaceChildren(
      kvTable(
        Object.entries(convertUnits(family.value, from.value, amount.valueAsNumber)).map(([k, v]) => [
          k,
          Number(v.toPrecision(12)),
        ])
      )
    );
  }
  function reset() {
    from.replaceChildren(...Object.keys(units[family.value]).map((k) => h('option', k)));
    update();
  }
  w.action('Copy conversions', () => copyText(w.result.innerText));
  w.action('Download conversions', () => download(w.result.innerText, 'conversions.txt'));
  family.onchange = w.safe(reset);
  from.onchange = amount.oninput = w.safe(update);
  reset();
}
function qr(root, ctx) {
  const w = workspace(root),
    mode = w.choice('Content', ['URL', 'Text', 'Wi-Fi', 'Email', 'Phone', 'SMS', 'vCard']);
  const value = w.entry('Value', ctx.input || 'https://example.com'),
    extra = w.entry('Password / message / phone', '');
  const security = w.choice('Wi-Fi security', ['WPA', 'WEP', 'nopass']);
  const level = w.choice('Error correction', ['L', 'M', 'Q', 'H'], 'M'),
    size = w.entry('Pixels', 320, 'number', { min: 64, max: 2048 }),
    margin = w.entry('Quiet zone (modules)', 4, 'number', { min: 0, max: 32 });
  const fg = w.entry('Foreground', '#101820', 'color'),
    bg = w.entry('Background', '#ffffff', 'color');
  let svg;
  function update() {
    svg = null;
    w.result.replaceChildren();
    const raw = value.value,
      escape = (s) => s.replace(/([\\;,:"])/g, '\\$1').replace(/\r?\n/g, '\\n');
    const payload =
      {
        'Wi-Fi': 'WIFI:T:' + security.value + ';S:' + escape(raw) + ';P:' + escape(extra.value) + ';;',
        Email: 'mailto:' + raw,
        Phone: 'tel:' + raw,
        SMS: 'sms:' + raw + '?body=' + encodeURIComponent(extra.value),
        vCard: [
          'BEGIN:VCARD',
          'VERSION:3.0',
          'N:' + escape(raw) + ';;;;',
          'FN:' + escape(raw),
          'TEL:' + escape(extra.value),
          'END:VCARD',
        ].join('\r\n'),
      }[mode.value] ?? raw;
    if (!raw) return;
    if (!size.validity.valid || !margin.validity.valid || !size.value || !margin.value)
      throw new Error('Check image size and margin.');
    const qr = globalThis.qrcode(0, level.value);
    qr.addData(Array.from(new TextEncoder().encode(payload), (n) => String.fromCharCode(n)).join(''), 'Byte');
    qr.make();
    const m = Number(margin.value),
      n = qr.getModuleCount(),
      dimension = n + 2 * m;
    let path = '';
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += 'M' + (m + c) + ' ' + (m + r) + 'h1v1h-1z';
    svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      size.value +
      '" height="' +
      size.value +
      '" viewBox="0 0 ' +
      dimension +
      ' ' +
      dimension +
      '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="' +
      bg.value +
      '"/><path fill="' +
      fg.value +
      '" d="' +
      path +
      '"/></svg>';
    w.result.append(
      h('img', { alt: 'Generated QR code', src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) })
    );
  }
  w.controls.oninput = w.safe(update);
  w.action('Use current page URL', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!/^https?:/.test(tab?.url || ''))
      throw new Error('Open DevKit from the toolbar on a web page to read its URL.');
    mode.value = 'URL';
    value.value = tab.url;
    update();
  });
  function blob() {
    update();
    if (!svg) throw new Error('Enter content first.');
    return new Blob([svg], { type: 'image/svg+xml' });
  }
  w.action('Download SVG', () => saveBlob(blob(), 'qr.svg'));
  w.action('Download PNG', async () => {
    const img = await loadImage(blob()),
      c = h('canvas', { width: img.width, height: img.height });
    c.getContext('2d').drawImage(img, 0, 0);
    saveBlob(await canvasBlob(c), 'qr.png');
  });
  update();
}
export default [
  {
    id: 'qr-code-generator',
    name: 'QR Code Generator',
    category: 'Utilities',
    tags: ['text'],
    description: 'Create a QR code for a link, contact or wireless network.',
    render: qr,
  },
  {
    id: 'unit-converter',
    name: 'Unit Converter',
    category: 'Utilities',
    tags: [],
    description: 'Compare units across eleven measurement categories.',
    render: converter,
  },
];

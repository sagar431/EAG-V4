import { h, download } from '../ui/dom.js';
import { button, input, fileDrop, kvTable } from '../ui/components.js';
import { workspace, loadImage } from '../ui/workspace.js';
import { invoiceTotals } from '../lib/invoice.js';

function render(root) {
  const w = workspace(root);
  const fields = Object.fromEntries(
    ['Business', 'Client', 'Invoice number', 'Due date', 'Notes', 'Terms'].map((name) => [
      name,
      w.entry(name, '', name === 'Due date' ? 'date' : 'text'),
    ])
  );
  const currency = w.choice('Currency', ['INR', 'USD', 'EUR', 'GBP']),
    regime = w.choice('Tax regime', ['VAT', 'CGST + SGST', 'IGST']),
    discount = w.entry('Discount (%)', '0', 'number', { min: 0, max: 100, step: 0.01 });
  const rows = h('div'),
    preview = h('article.print-content.invoice-preview');
  let items = [],
    logo = '';
  function model() {
    return {
      details: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.value])),
      currency: currency.value,
      regime: regime.value,
      discount: discount.value,
      items,
      logo,
    };
  }
  function update() {
    preview.replaceChildren();
    const totals = invoiceTotals(items, discount.value, regime.value);
    const fmt = new Intl.NumberFormat(currency.value === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: currency.value,
    });
    preview.append(
      h('h2', 'Invoice ' + fields['Invoice number'].value),
      ...(logo ? [h('img', { src: logo, alt: 'Business logo', style: { maxWidth: '120px' } })] : []),
      h('strong', fields.Business.value),
      h('p', 'Bill to ' + fields.Client.value),
      h('p', 'Due ' + fields['Due date'].value),
      ...items.map((x) =>
        h('p', (x.description || 'Item') + ' · ' + x.qty + ' × ' + fmt.format(x.rate) + ' · ' + x.tax + '%')
      ),
      kvTable(
        Object.entries(totals).map(([k, v]) => [k, fmt.format(v)]),
        { copyable: false }
      ),
      h('p', fields.Notes.value),
      h('p', fields.Terms.value)
    );
  }
  function draw() {
    rows.replaceChildren(
      ...items.map((item, i) =>
        h(
          'section.block',
          h('h3', 'Line ' + (i + 1)),
          ...['description', 'qty', 'rate', 'tax'].map((key) => {
            const el = input({
              value: item[key],
              type: key === 'description' ? 'text' : 'number',
              label: key,
              step: 0.01,
              min: 0,
              oninput: w.safe(() => {
                item[key] = el.value;
                update();
              }),
            });
            return h('label.field', key, el);
          }),
          button('Remove line', () => {
            items.splice(i, 1);
            draw();
          })
        )
      )
    );
    update();
  }
  function add() {
    items.push({ description: '', qty: '1', rate: '0', tax: '0' });
    draw();
  }
  w.controls.oninput = w.safe(update);
  w.action('Add line', add);
  w.action('Print / Save PDF', () => {
    update();
    window.print();
  });
  w.action('Export JSON', () => {
    update();
    download(JSON.stringify(model(), null, 2), 'invoice.json', 'application/json');
  });
  w.controls.append(
    fileDrop({
      accept: 'application/json,.json',
      label: 'Import invoice JSON',
      onfiles: w.safe(async ([file]) => {
        const data = JSON.parse(await file.text());
        if (
          !Array.isArray(data.items) ||
          data.items.length > 2000 ||
          !data.details ||
          !['INR', 'USD', 'EUR', 'GBP'].includes(data.currency) ||
          !['VAT', 'CGST + SGST', 'IGST'].includes(data.regime)
        )
          throw new Error('Invalid invoice JSON.');
        invoiceTotals(data.items, data.discount, data.regime);
        if (data.logo && !/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(data.logo))
          throw new Error('Invalid invoice logo.');
        for (const [key, el] of Object.entries(fields)) el.value = data.details[key] ?? '';
        currency.value = data.currency;
        regime.value = data.regime;
        discount.value = data.discount;
        items = data.items;
        logo = data.logo || '';
        draw();
      }),
    }),
    fileDrop({
      accept: 'image/png,image/jpeg',
      label: 'Choose business logo',
      onfiles: w.safe(async ([file]) => {
        const img = await loadImage(file),
          scale = Math.min(1, 320 / img.width, 320 / img.height);
        const c = h('canvas', {
          width: Math.max(1, Math.round(scale * img.width)),
          height: Math.max(1, Math.round(scale * img.height)),
        });
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        logo = c.toDataURL();
        update();
      }),
    })
  );
  w.result.append(rows, preview);
  add();
}
export default [
  {
    id: 'invoice-generator',
    name: 'Invoice Generator',
    category: 'Business',
    tags: ['json'],
    description: 'Prepare a printable invoice with discounts, VAT or Indian GST.',
    render,
  },
];

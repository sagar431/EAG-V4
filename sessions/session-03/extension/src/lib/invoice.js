// Decimal arithmetic in hundredths. Round half up at the individual line.
function hundredths(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new Error('Use non-negative amounts with up to two decimal places.');
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0'));
}
const rounded = (a, b) => (a + b / 2n) / b;
export function invoiceTotals(lines, discount = '0', regime = 'VAT') {
  const percent = hundredths(discount);
  if (percent > 10000n) throw new Error('Discount cannot exceed 100%.');
  let subtotal = 0n,
    taxable = 0n,
    tax = 0n;
  for (const line of lines) {
    const base = rounded(hundredths(line.qty) * hundredths(line.rate), 100n);
    const net = rounded(base * (10000n - percent), 10000n);
    subtotal += base;
    taxable += net;
    tax += rounded(net * hundredths(line.tax), 10000n);
  }
  const split = regime === 'CGST + SGST';
  const amounts = {
    Subtotal: subtotal,
    Discount: subtotal - taxable,
    Taxable: taxable,
    ...(split ? { CGST: tax / 2n, SGST: tax - tax / 2n } : { [regime]: tax }),
    Total: taxable + tax,
  };
  return Object.fromEntries(
    Object.entries(amounts).map(([k, v]) => [k, v / 100n + '.' + String(v % 100n).padStart(2, '0')])
  );
}

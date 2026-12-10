// Color, contrast, CSS unit, layout and number-base tools.
import { h, debounce, copyText, toast } from '../ui/dom.js';
import { output, errorBox, options, input, button, notice, kvTable, field, dataTable, select, segmented, copyChips } from '../ui/components.js';
import * as DS from '../lib/design.js';

function swatch(hex, label) {
  return h('button.swatch', { type: 'button', title: `Copy ${hex}`, style: { background: hex }, onclick: () => copyText(hex) }, label ? h('span', label) : null);
}

function numberRow(label, value, oninput, { step = 'any', min } = {}) {
  const el = input({ type: 'number', value: String(value), step, min, oninput: debounce(oninput, 100), label });
  el.classList.add('narrow');
  return [el, h('label.inline', h('span', label), el)];
}

export default [
  {
    id: 'color-picker', name: 'Color Picker', category: 'Design', tags: [], popular: true, description: 'Pick and convert HEX, RGB, HSL, HSV and OKLCH', keywords: 'color picker convert hex rgb hsl hsv oklch eyedropper palette',
    render(root, ctx) {
      const err = errorBox();
      const out = h('div');
      const pal = h('div');
      const native = h('input', { type: 'color', value: '#4f46e5', 'aria-label': 'Color picker' });
      const text = input({ value: ctx.input ?? '#4f46e5', mono: true, placeholder: '#4f46e5, rgb(), hsl(), oklch() or a name', oninput: debounce(() => fromText(), 120), label: 'Color' });
      text.classList.add('wide');
      const alpha = h('input', { type: 'range', min: 0, max: 100, value: 100, 'aria-label': 'Alpha' });
      const preview = h('div.color-preview');
      let color = DS.parseColor('#4f46e5');
      function render(src) {
        const f = DS.colorFormats(color);
        if (src !== 'native') native.value = DS.rgbToHex({ ...color, a: 1 });
        if (src !== 'alpha') alpha.value = Math.round(color.a * 100);
        preview.style.setProperty('--c', f.hex);
        out.replaceChildren(kvTable([['HEX', f.hex], ['RGB', f.rgb], ['RGB (legacy)', f.rgbLegacy], ['HSL', f.hsl], ['HSV', f.hsv], ['OKLCH', f.oklch], ['CSS variable', `--color-primary: ${f.hex};`]]),
          kvTable([['Contrast on white', `${DS.contrastRatio(color, { r: 255, g: 255, b: 255 }).ratio}:1`], ['Contrast on black', `${DS.contrastRatio(color, { r: 0, g: 0, b: 0 }).ratio}:1`]], { copyable: false }));
        const p = DS.palette(color);
        pal.replaceChildren(h('h3', 'Shades'), h('div.swatches', p.shades.map((x) => swatch(x))), h('h3', 'Harmonies'),
          ...[['Complementary', p.complementary], ['Analogous', p.analogous], ['Triadic', p.triadic]].map(([n, list]) => h('div.harmony', h('span', n), h('div.swatches', list.map((x) => swatch(x))))));
        err.clear();
      }
      function fromText() { try { color = DS.parseColor(text.value); render('text'); } catch (e) { err.show(e.message); } }
      native.addEventListener('input', () => { color = { ...DS.parseColor(native.value), a: color.a }; text.value = DS.colorFormats(color).hex; render('native'); });
      alpha.addEventListener('input', () => { color = { ...color, a: Number(alpha.value) / 100 }; text.value = DS.colorFormats(color).hex; render('alpha'); });
      const eye = 'EyeDropper' in globalThis ? button('Pick from screen', async () => {
        try { const r = await new globalThis.EyeDropper().open(); text.value = r.sRGBHex; fromText(); } catch { /* cancelled */ }
      }, { iconName: 'eyedropper' }) : null;
      root.append(h('div.row.color-top', preview, native, eye), field('Color', text), h('label.inline', h('span', 'Alpha'), alpha), err, out, pal);
      fromText();
    },
  },
  {
    id: 'contrast-checker', name: 'Contrast Checker', category: 'Design', tags: [], popular: true, description: 'WCAG 2 contrast ratio for text and UI', keywords: 'contrast wcag accessibility a11y ratio aa aaa',
    render(root) {
      const err = errorBox();
      const out = h('div');
      const sample = h('div.contrast-sample', h('div.big', 'Large text 24px'), h('div', 'Normal body text at 16px. The quick brown fox jumps over the lazy dog.'), h('button', { type: 'button', tabindex: -1 }, 'Button'));
      const fg = input({ value: '#6b7280', mono: true, oninput: debounce(() => run(), 100), label: 'Text color' });
      const bg = input({ value: '#ffffff', mono: true, oninput: debounce(() => run(), 100), label: 'Background' });
      const fgPick = h('input', { type: 'color', value: '#6b7280', 'aria-label': 'Pick text color', oninput: () => { fg.value = fgPick.value; run(); } });
      const bgPick = h('input', { type: 'color', value: '#ffffff', 'aria-label': 'Pick background color', oninput: () => { bg.value = bgPick.value; run(); } });
      function run() {
        try {
          const f = DS.parseColor(fg.value); const b = DS.parseColor(bg.value);
          const r = DS.contrastRatio(f, b);
          const fHex = DS.rgbToHex(f); const bHex = DS.rgbToHex({ ...b, a: 1 });
          fgPick.value = DS.rgbToHex({ ...f, a: 1 }); bgPick.value = bHex;
          sample.style.color = fHex; sample.style.background = bHex;
          sample.querySelector('button').style.cssText = `border:2px solid ${fHex};color:${fHex};background:transparent`;
          const badge = (ok, label) => h(`div.wcag.${ok ? 'pass' : 'fail'}`, h('strong', ok ? 'Pass' : 'Fail'), h('span', label));
          const sugg = !r.normalAA ? DS.suggestForeground(f, b, 4.5) : null;
          out.replaceChildren(h('div.ratio', `${r.ratio.toFixed(2)}:1`),
            h('div.wcag-grid', badge(r.normalAA, 'AA normal text (4.5:1)'), badge(r.normalAAA, 'AAA normal text (7:1)'), badge(r.largeAA, 'AA large text (3:1)'), badge(r.largeAAA, 'AAA large text (4.5:1)'), badge(r.uiAA, 'UI components & graphics (3:1)')),
            sugg ? h('div.notice.info', 'Nearest passing text color (AA): ', h('button.chip.mono', { type: 'button', onclick: () => { fg.value = sugg.color; run(); } }, sugg.color), ` (${sugg.direction})`) : null);
          err.clear();
        } catch (e) { err.show(e.message); }
      }
      root.append(h('div.row', field('Text', h('div.row', fgPick, fg)), field('Background', h('div.row', bgPick, bg)), button('', () => { const t = fg.value; fg.value = bg.value; bg.value = t; run(); }, { iconName: 'swap', kind: 'ghost', title: 'Swap colors' })), err, sample, out,
        notice('Large text means at least 24px regular or 18.66px bold. Translucent text colors are composited over the background.'));
      run();
    },
  },
  {
    id: 'css-clamp-generator', name: 'CSS clamp() Generator', category: 'Design', tags: [], description: 'Fluid font sizes and spacing between two viewport widths', keywords: 'css clamp fluid typography responsive font size',
    render(root) {
      const out = output({ rows: 2, label: 'CSS' });
      const err = errorBox();
      const table = h('div');
      const preview = h('div.clamp-preview', 'Fluid text');
      const [minS, minSRow] = numberRow('Min size (px)', 16, () => run());
      const [maxS, maxSRow] = numberRow('Max size (px)', 32, () => run());
      const [minV, minVRow] = numberRow('Min viewport (px)', 360, () => run());
      const [maxV, maxVRow] = numberRow('Max viewport (px)', 1280, () => run());
      const [root_, rootRow] = numberRow('Root font (px)', 16, () => run());
      const unit = segmented([['rem', 'rem'], ['px', 'px']], { value: 'rem', onchange: () => run() });
      const prop = select(['font-size', 'padding', 'margin', 'gap', 'width', 'line-height', 'letter-spacing'], { onchange: () => run(), label: 'Property' });
      function run() {
        try {
          const c = DS.clampCss({ minSize: Number(minS.value), maxSize: Number(maxS.value), minViewport: Number(minV.value), maxViewport: Number(maxV.value), rootFont: Number(root_.value) || 16, unit: unit.value });
          out.set(`${prop.value}: ${c.css};`);
          preview.style.fontSize = c.css;
          table.replaceChildren(dataTable([{ key: 'vp', label: 'Viewport' }, { key: 'size', label: 'Computed size' }], [320, 375, 480, 768, 1024, 1280, 1440, 1920].map((vp) => ({ vp: `${vp}px`, size: `${c.sizeAt(vp).toFixed(2)}px` }))));
          err.clear();
        } catch (e) { err.show(e.message); out.set(''); }
      }
      root.append(h('div.options', minSRow, maxSRow, minVRow, maxVRow, rootRow), options(unit, prop), err, out, preview, table);
      run();
    },
  },
  {
    id: 'px-rem-converter', name: 'px ⇄ rem / em Converter', category: 'Design', tags: [], description: 'Pixels to rem and em (and back) for any root size', keywords: 'px rem em convert css units',
    render(root) {
      const [base, baseRow] = numberRow('Root / parent font size (px)', 16, () => draw(), { min: 1 });
      const px = input({ type: 'number', value: '24', step: 'any', label: 'Pixels' });
      const rem = input({ type: 'number', value: '1.5', step: 'any', label: 'rem / em' });
      px.addEventListener('input', () => { rem.value = String(DS.pxToRem(Number(px.value), Number(base.value) || 16)); draw(); });
      rem.addEventListener('input', () => { px.value = String(DS.remToPx(Number(rem.value), Number(base.value) || 16)); draw(); });
      const table = h('div');
      const quick = h('div');
      function draw() {
        const b = Number(base.value) || 16;
        rem.value = String(DS.pxToRem(Number(px.value), b));
        quick.replaceChildren(copyChips([`${px.value}px`, `${rem.value}rem`, `${rem.value}em`]));
        table.replaceChildren(dataTable([{ key: 'px', label: 'px' }, { key: 'rem', label: 'rem' }], [4, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96].map((p) => ({ px: p, rem: DS.pxToRem(p, b) }))));
      }
      root.append(baseRow, h('div.row.converter', field('Pixels', px), h('span.eq', '='), field('rem / em', rem)), quick, h('h3', 'Reference'), table);
      draw();
    },
  },
  {
    id: 'viewport-units', name: 'Viewport Unit Calculator', category: 'Design', tags: [], description: 'vw, vh, vmin and vmax to pixels', keywords: 'viewport vw vh vmin vmax css units calculator',
    render(root) {
      const out = h('div');
      const [w, wRow] = numberRow('Viewport width', 1440, () => run());
      const [hh, hRow] = numberRow('Viewport height', 900, () => run());
      const presets = [['Mobile', 390, 844], ['Tablet', 820, 1180], ['Laptop', 1440, 900], ['Desktop', 1920, 1080], ['This window', innerWidth, innerHeight]];
      const [px, pxRow] = numberRow('Pixels', 120, () => run());
      const [val, valRow] = numberRow('Value', 50, () => run());
      const unit = select(['vw', 'vh', 'vmin', 'vmax'], { onchange: () => run(), label: 'Unit' });
      function run() {
        const W = Number(w.value) || 1; const H = Number(hh.value) || 1;
        const r = DS.viewportUnits(Number(px.value), W, H);
        out.replaceChildren(h('h3', `${px.value}px is`), copyChips([`${r.vw}vw`, `${r.vh}vh`, `${r.vmin}vmin`, `${r.vmax}vmax`]),
          h('h3', `${val.value}${unit.value} is`), copyChips([`${DS.viewportToPx(Number(val.value), unit.value, W, H)}px`]));
      }
      root.append(h('div.options', wRow, hRow), h('div.chips', presets.map(([n, a, b]) => h('button.chip', { type: 'button', onclick: () => { w.value = a; hh.value = b; run(); } }, `${n} ${a}×${b}`))), h('div.options', pxRow, valRow, unit), out);
      run();
    },
  },
  {
    id: 'grid-calculator', name: '8px Grid Calculator', category: 'Design', tags: [], description: 'Snap sizes to an 8-point (or any) grid', keywords: '8px grid spacing snap design system 4pt',
    render(root) {
      const out = h('div');
      const [v, vRow] = numberRow('Value (px)', 13, () => run());
      const [g, gRow] = numberRow('Grid (px)', 8, () => run(), { min: 1 });
      function run() {
        const s = DS.snapToGrid(Number(v.value), Number(g.value) || 8);
        out.replaceChildren(kvTable([['Nearest', `${s.nearest}px`], ['Round down', `${s.down}px`], ['Round up', `${s.up}px`]]), h('h3', 'Spacing scale'),
          h('div.scale', s.scale.map((x) => h('button.scale-row', { type: 'button', onclick: () => copyText(`${x}px`) }, h('span.mono', `${x}px`), h('span.bar', { style: { width: `${Math.min(x, 128) * 2}px` } }), h('span.hint', `${x / 16}rem`)))));
      }
      root.append(h('div.options', vRow, gRow, h('div.chips', [4, 8, 10, 12].map((x) => h('button.chip', { type: 'button', onclick: () => { g.value = x; run(); } }, `${x}pt`)))), out);
      run();
    },
  },
  {
    id: 'golden-ratio', name: 'Golden Ratio Calculator', category: 'Design', tags: [], description: 'Split a size by φ and build a golden type scale', keywords: 'golden ratio phi 1.618 type scale layout',
    render(root) {
      const out = h('div');
      const [v, vRow] = numberRow('Size', 960, () => run());
      const [base, bRow] = numberRow('Base font (px)', 16, () => run());
      const ratio = select([[String(DS.PHI), 'Golden ratio 1.618'], ['1.5', 'Perfect fifth 1.5'], ['1.333', 'Perfect fourth 1.333'], ['1.25', 'Major third 1.25'], ['1.2', 'Minor third 1.2'], ['1.125', 'Major second 1.125']], { onchange: () => run(), label: 'Ratio' });
      function run() {
        const g = DS.goldenRatio(Number(v.value));
        const scale = DS.typeScale(Number(base.value) || 16, Number(ratio.value));
        out.replaceChildren(kvTable([['Larger part (a)', g.larger], ['Smaller part (b)', g.smaller], ['Size × φ', g.timesPhi], ['Size ÷ φ', g.dividedByPhi]]),
          h('div.golden-bar', h('div', { style: { flex: g.larger } }, `${g.larger}`), h('div', { style: { flex: g.smaller } }, `${g.smaller}`)),
          h('h3', 'Type scale'), h('div.type-scale', scale.map((s) => h('div', { style: { fontSize: `${Math.min(s.px, 80)}px` } }, h('span.hint', `${s.step >= 0 ? '+' : ''}${s.step} · ${s.px}px / ${s.rem}rem `), 'Aa'))),
          output({ rows: 6, label: 'CSS custom properties' }));
        out.lastChild.set(`:root {\n${scale.map((s) => `  --step-${s.step < 0 ? `n${-s.step}` : s.step}: ${s.rem}rem;`).join('\n')}\n}`);
      }
      root.append(h('div.options', vRow, bRow, ratio), out);
      run();
    },
  },
  {
    id: 'number-base-converter', name: 'Number Base Converter', category: 'Developer', tags: [], description: 'Binary, octal, decimal, hex and any base 2–36, any size', keywords: 'number base convert binary hex octal decimal radix bigint',
    render(root) {
      const err = errorBox();
      const fields = {};
      const customBase = input({ type: 'number', value: '36', min: 2, max: 36, label: 'Custom base' });
      customBase.classList.add('narrow');
      const twos = h('div');
      const bases = [['2', 'Binary (2)'], ['8', 'Octal (8)'], ['10', 'Decimal (10)'], ['16', 'Hexadecimal (16)'], ['custom', 'Custom']];
      let value = 255n;
      function render(skip) {
        for (const [k] of bases) {
          if (k === skip) continue;
          const b = k === 'custom' ? Number(customBase.value) || 36 : Number(k);
          fields[k].value = DS.formatBigInt(value, b);
        }
        const rows = [8, 16, 32, 64].map((bits) => ({ bits: `${bits}-bit`, value: DS.twosComplement(value, bits) ?? 'out of range' }));
        twos.replaceChildren(h('details', h('summary', "Two's complement"), dataTable([{ key: 'bits', label: 'Width' }, { key: 'value', label: 'Bits' }], rows)), kvTable([['Bit length', value === 0n ? 1 : DS.formatBigInt(value < 0n ? -value : value, 2).length]], { copyable: false }));
      }
      for (const [k, label] of bases) {
        fields[k] = input({ mono: true, label, oninput: debounce(() => {
          try {
            const b = k === 'custom' ? Number(customBase.value) || 36 : Number(k);
            value = fields[k].value.trim() ? DS.parseBigInt(fields[k].value, b) : 0n;
            err.clear();
            render(k);
          } catch (e) { err.show(e.message); }
        }, 100) });
        fields[k].classList.add('wide');
      }
      customBase.addEventListener('input', () => render());
      root.append(...bases.map(([k, label]) => field(label, k === 'custom' ? h('div.row', customBase, fields[k]) : fields[k])), err, twos, notice('Arbitrary precision: numbers of any size are supported. Underscores, commas and 0x/0b/0o prefixes are ignored.'));
      render();
    },
  },
];

export { toast, notice };

// Generic "input → options → output" tool builder used by most text-based tools.
import { h, debounce } from './dom.js';
import { inputPane, output, errorBox, options as optionsRow, select, checkbox, input, segmented, field, button } from './components.js';

/**
 * spec = {
 *   placeholder, sample, rows, filename, mime,
 *   modes: [['encode','Encode'],['decode','Decode']]  // optional two-way tools
 *   options: [{ id, label, type: 'select'|'checkbox'|'number'|'text', choices, default }],
 *   run(input, opts, mode) => string | { output, meta } | Promise<...>
 *   after(outputEl, result)  // optional extra rendering
 * }
 */
export function transformTool(spec) {
  return (root, ctx) => {
    const err = errorBox();
    const extra = h('div.extra');
    const state = {};
    let mode = spec.modes ? (ctx.mode ?? spec.modes[0][0]) : undefined;

    const inPane = inputPane({
      label: spec.inputLabel ?? 'Input',
      placeholder: spec.placeholder ?? 'Paste or type here…',
      rows: spec.rows ?? 8,
      value: ctx.input ?? '',
      oninput: debounce(run, spec.debounce ?? 120),
      accept: spec.accept ?? '',
    });
    const outPane = output({ rows: spec.outRows ?? spec.rows ?? 8, filename: spec.filename ?? 'output.txt', mime: spec.mime ?? 'text/plain', label: spec.outputLabel ?? 'Output' });

    const controls = [];
    if (spec.modes) {
      const seg = segmented(spec.modes, { value: mode, onchange: (v) => { mode = v; run(); }, label: 'Direction' });
      controls.push(seg);
      controls.push(button('', () => {
        const out = outPane.get();
        const next = spec.modes.find(([k]) => k !== mode)[0];
        seg.value = next;
        mode = next;
        inPane.set(out);
      }, { iconName: 'swap', title: 'Swap: use output as input and reverse direction', kind: 'ghost' }));
    }
    for (const o of spec.options ?? []) {
      let el;
      if (o.type === 'checkbox') {
        el = checkbox(o.label, { checked: !!o.default, onchange: () => { state[o.id] = el.input.checked; run(); } });
        state[o.id] = !!o.default;
        controls.push(el);
        continue;
      }
      if (o.type === 'select') {
        el = select(o.choices, { value: o.default, onchange: () => { state[o.id] = el.value; run(); }, label: o.label });
      } else {
        el = input({ type: o.type === 'number' ? 'number' : 'text', value: o.default ?? '', placeholder: o.placeholder ?? '', min: o.min, max: o.max, oninput: debounce(() => { state[o.id] = o.type === 'number' ? Number(el.value) : el.value; run(); }, 150), label: o.label });
        el.classList.add(o.type === 'number' ? 'narrow' : 'medium');
      }
      state[o.id] = o.default;
      controls.push(h('label.inline', h('span', o.label), el));
    }
    if (spec.sample) controls.push(button('Sample', () => inPane.set(typeof spec.sample === 'function' ? spec.sample(mode) : spec.sample), { kind: 'ghost' }));

    async function run() {
      const value = inPane.get();
      if (!value && !spec.runOnEmpty) { outPane.set(''); err.clear(); extra.replaceChildren(); return; }
      try {
        const res = await spec.run(value, { ...state }, mode);
        const out = typeof res === 'object' && res !== null && 'output' in res ? res : { output: res };
        outPane.set(out.output, out.meta ?? '');
        err.clear();
        extra.replaceChildren();
        if (spec.after) await spec.after(extra, out, { ...state }, mode, value);
      } catch (e) {
        outPane.set('');
        extra.replaceChildren();
        err.show(e.message, e.snippet ? `Line ${e.line}: ${e.snippet}${e.hint ? `\n${e.hint}` : ''}` : e.hint);
      }
    }

    root.append(
      controls.length ? optionsRow(...controls) : null,
      h('div.split', inPane, outPane),
      err,
      extra,
    );
    if (spec.runOnEmpty || inPane.get()) run();
    return { focus: () => inPane.textarea.focus(), setInput: (v) => inPane.set(v) };
  };
}

export { field };

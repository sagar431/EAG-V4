// HTML, CSS, XML formatters plus sandboxed playgrounds and HTML to PDF.
import { h, debounce, download, copyText } from '../ui/dom.js';
import { inputPane, output, errorBox, options, button, notice, textarea, segmented, checkbox, dataTable } from '../ui/components.js';
import { transformTool } from '../ui/transform.js';
import * as M from '../lib/markup.js';

const SAMPLE_HTML = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Invoice</title><style>body{font-family:sans-serif}</style></head><body><!-- header --><header class="top"><h1>Invoice <small>#1042</small></h1></header><main><p>Hello <strong>Ana</strong>, here is your <a href="/inv/1042">invoice</a>.</p><ul><li>Plan: Pro</li><li>Total: ₹4,999</li></ul><img src="logo.png" alt="Logo"><br></main><script>console.log("loaded")</script></body></html>';
const SAMPLE_CSS = '@import url("fonts.css");:root{--brand:#4f46e5;--radius:8px}.btn,.btn-primary>span{display:inline-flex;padding:0px 12px;background:var(--brand);border-radius:var(--radius);color:#ffffff}/* hover */.btn:hover{opacity:0.85}@media (max-width:600px){.btn{width:100%}}';

/** Hosts a sandboxed page (manifest "sandbox" key) that runs user code without network access. */
function sandboxFrame(onConsole) {
  const frame = h('iframe.sandbox-frame', { src: 'sandbox.html', title: 'Sandboxed preview', referrerpolicy: 'no-referrer' });
  let ready = false;
  let pending = null;
  const onMsg = (e) => {
    if (e.source !== frame.contentWindow) return;
    if (e.data?.type === 'ready') { ready = true; if (pending) { frame.contentWindow.postMessage(pending, '*'); pending = null; } }
    if (e.data?.type === 'console') onConsole?.(e.data);
  };
  window.addEventListener('message', onMsg);
  frame.run = (payload) => {
    const msg = { type: 'run', ...payload };
    if (ready) frame.contentWindow.postMessage(msg, '*'); else pending = msg;
  };
  frame.dispose = () => window.removeEventListener('message', onMsg);
  return frame;
}

function consoleView() {
  const el = h('div.console', { role: 'log', 'aria-live': 'polite' });
  el.add = ({ level, args }) => {
    el.append(h(`div.console-line.${level}`, h('span.lvl', level), args.join(' ')));
    el.scrollTop = el.scrollHeight;
  };
  el.reset = () => el.replaceChildren();
  return el;
}

function playground({ html = true, css = true, js = true, defaults }) {
  return (root) => {
    const con = consoleView();
    const frame = sandboxFrame((m) => con.add(m));
    const editors = {};
    const auto = checkbox('Auto-run', { checked: true });
    const run = () => { con.reset(); frame.run({ html: editors.html?.value ?? defaults.html ?? '', css: editors.css?.value ?? '', js: editors.js?.value ?? '' }); };
    const later = debounce(() => { if (auto.input.checked) run(); }, 500);
    const panes = [];
    for (const [key, on, label] of [['html', html, 'HTML'], ['css', css, 'CSS'], ['js', js, 'JavaScript']]) {
      if (!on) continue;
      editors[key] = textarea({ rows: 9, value: defaults[key] ?? '', oninput: later, label });
      panes.push(h('div.input-pane', h('div.output-head', h('span.label', label)), editors[key]));
    }
    const exportHtml = () => `<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<style>\n${editors.css?.value ?? ''}\n</style>\n</head>\n<body>\n${editors.html?.value ?? defaults.html ?? ''}\n<script>\n${editors.js?.value ?? ''}\n</script>\n</body>\n</html>\n`;
    root.append(
      notice('Code runs in an isolated sandbox with no network access and no access to DevKit or your tabs.'),
      options(button('Run', run, { kind: 'primary', iconName: 'play' }), auto, button('Download .html', () => download(exportHtml(), 'playground.html', 'text/html'), { kind: 'ghost', iconName: 'download' }), button('Copy', () => copyText(exportHtml()), { kind: 'ghost', iconName: 'copy' })),
      h(`div.${panes.length > 1 ? 'split' : 'single'}`, panes),
      h('h3', 'Preview'), frame, js ? h('h3', 'Console') : null, js ? con : null,
    );
    run();
    const obs = new MutationObserver(() => { if (!root.isConnected) { frame.dispose(); obs.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: true });
  };
}

/** Remove scripts, event handlers and javascript: URLs before rendering user HTML. */
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, iframe, object, embed, frame, frameset, base, meta[http-equiv], link[rel=import], form').forEach((n) => n.remove());
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || ((name === 'href' || name === 'src' || name === 'xlink:href' || name === 'action' || name === 'formaction') && /^(javascript|vbscript|data:text\/html)/.test(val.replace(/\s/g, '')))) el.removeAttribute(attr.name);
      if (name === 'srcdoc') el.removeAttribute(attr.name);
    }
  }
  return doc;
}

export default [
  {
    id: 'html-formatter', name: 'HTML Formatter', category: 'Formatters', tags: ['html'], description: 'Beautify HTML with consistent indentation', keywords: 'html format beautify pretty indent',
    render: transformTool({
      sample: SAMPLE_HTML, filename: 'formatted.html', mime: 'text/html', accept: '.html,.htm',
      options: [{ id: 'indent', label: 'Indent', type: 'select', choices: [['2', '2 spaces'], ['4', '4 spaces'], ['\t', 'Tab']], default: '2' }, { id: 'wrap', label: 'Wrap attributes over 80 chars', type: 'checkbox' }],
      run: (s, o) => M.formatHtml(s, { indent: o.indent === '\t' ? '\t' : Number(o.indent), wrapAttributes: o.wrap ? 80 : 0 }),
    }),
  },
  {
    id: 'html-minifier', name: 'HTML Minifier', category: 'Formatters', tags: ['html'], description: 'Remove whitespace and comments from HTML', keywords: 'html minify compress',
    render: transformTool({
      sample: () => M.formatHtml(SAMPLE_HTML), filename: 'min.html', mime: 'text/html', accept: '.html,.htm',
      options: [{ id: 'comments', label: 'Remove comments', type: 'checkbox', default: true }, { id: 'bool', label: 'Collapse boolean attributes', type: 'checkbox' }],
      run: (s, o) => { const out = M.minifyHtml(s, { removeComments: o.comments, collapseBooleans: o.bool }); return { output: out, meta: `${s.length.toLocaleString()} → ${out.length.toLocaleString()} chars (−${s.length ? (((s.length - out.length) / s.length) * 100).toFixed(1) : 0}%)` }; },
    }),
  },
  {
    id: 'css-formatter', name: 'CSS Formatter', category: 'Formatters', tags: [], description: 'Beautify CSS rules and media queries', keywords: 'css format beautify pretty',
    render: transformTool({
      sample: SAMPLE_CSS, filename: 'styles.css', mime: 'text/css', accept: '.css',
      options: [{ id: 'indent', label: 'Indent', type: 'select', choices: [['2', '2 spaces'], ['4', '4 spaces'], ['\t', 'Tab']], default: '2' }, { id: 'sel', label: 'One selector per line', type: 'checkbox', default: true }],
      run: (s, o) => M.formatCss(s, { indent: o.indent === '\t' ? '\t' : Number(o.indent), selectorPerLine: o.sel }),
    }),
  },
  {
    id: 'css-minifier', name: 'CSS Minifier', category: 'Formatters', tags: [], description: 'Smaller CSS with strings and comments handled safely', keywords: 'css minify compress',
    render: transformTool({
      sample: () => M.formatCss(SAMPLE_CSS), filename: 'styles.min.css', mime: 'text/css', accept: '.css',
      options: [{ id: 'keep', label: 'Keep /*! license */ comments', type: 'checkbox', default: true }],
      run: (s, o) => { const out = M.minifyCss(s, { keepImportantComments: o.keep }); return { output: out, meta: `${s.length.toLocaleString()} → ${out.length.toLocaleString()} chars` }; },
    }),
  },
  {
    id: 'xml-formatter', name: 'XML Formatter', category: 'Formatters', tags: ['xml'], description: 'Pretty-print, minify and validate XML', keywords: 'xml format pretty minify',
    render: transformTool({
      sample: '<?xml version="1.0" encoding="UTF-8"?><invoice id="1042" currency="INR"><customer><name>Ana Silva</name><email>ana@example.com</email></customer><items><item sku="PRO" qty="1">Pro plan</item><item sku="SEAT" qty="3"/></items><notes><![CDATA[Paid via UPI & card]]></notes></invoice>',
      filename: 'formatted.xml', mime: 'application/xml', accept: '.xml,.svg,.plist',
      options: [{ id: 'mode', label: 'Mode', type: 'select', choices: [['format', 'Format'], ['minify', 'Minify']], default: 'format' }, { id: 'indent', label: 'Indent', type: 'select', choices: [['2', '2'], ['4', '4'], ['\t', 'Tab']], default: '2' }, { id: 'collapse', label: 'Self-close empty tags', type: 'checkbox', default: true }],
      run: (s, o) => {
        const v = M.validateXml(s);
        if (!v.valid) { const e = v.errors[0]; throw Object.assign(new Error(`${e.message} (line ${e.line}, column ${e.column})`), { line: e.line, snippet: s.split('\n')[e.line - 1] }); }
        return o.mode === 'minify' ? M.minifyXml(s) : M.formatXml(s, { indent: o.indent === '\t' ? '\t' : Number(o.indent), collapseEmpty: o.collapse });
      },
    }),
  },
  {
    id: 'xml-validator', name: 'XML Validator', category: 'Formatters', tags: ['xml'], description: 'Check that XML is well-formed', keywords: 'xml validate well-formed lint',
    render(root, ctx) {
      const result = h('div');
      const pane = inputPane({ label: 'XML', value: ctx.input ?? '<catalog>\n  <book id="1">\n    <title>XML & You</title>\n  </book>\n  <book id="2" id="3">\n    <title>Broken</titel>\n  </book>\n</catalog>', rows: 12, oninput: debounce(run, 150), accept: '.xml,.svg' });
      function run() {
        if (!pane.get().trim()) { result.replaceChildren(); return; }
        const v = M.validateXml(pane.get());
        let native = null;
        try {
          const doc = new DOMParser().parseFromString(pane.get(), 'application/xml');
          const pe = doc.querySelector('parsererror');
          if (pe) native = pe.textContent.replace(/\s+/g, ' ').trim();
        } catch { /* ignore */ }
        result.replaceChildren(
          h(`div.status.${v.valid && !native ? 'ok' : 'bad'}`, v.valid && !native ? '✓ Well-formed XML' : `✗ ${v.errors.length || 1} problem${v.errors.length === 1 ? '' : 's'} found`),
          v.errors.length ? dataTable([{ key: 'line', label: 'Line' }, { key: 'column', label: 'Col' }, { key: 'message', label: 'Problem' }], v.errors, { mono: false }) : null,
          native && v.valid ? notice(`Browser parser: ${native}`, 'warn') : null,
        );
      }
      root.append(pane, result);
      run();
    },
  },
  {
    id: 'html-css-js-playground', name: 'HTML / CSS / JS Playground', category: 'Playgrounds', tags: ['html'], description: 'Write code and see it run in a locked-down sandbox', keywords: 'playground codepen jsfiddle html css javascript sandbox live preview',
    render: playground({ defaults: {
      html: '<div class="card">\n  <h2>Hello DevKit 👋</h2>\n  <button id="btn">Clicked 0 times</button>\n</div>',
      css: 'body { font-family: system-ui; display: grid; place-items: center; min-height: 90vh; background: #f5f5f7; }\n.card { background: white; padding: 24px; border-radius: 12px; box-shadow: 0 4px 20px #0001; }\nbutton { padding: 8px 14px; border-radius: 8px; border: 0; background: #4f46e5; color: white; cursor: pointer; }',
      js: "let n = 0;\ndocument.getElementById('btn').addEventListener('click', (e) => {\n  n++;\n  e.target.textContent = `Clicked ${n} times`;\n  console.log('clicks:', n);\n});\nconsole.log('Ready');",
    } }),
  },
  {
    id: 'css-playground', name: 'CSS Playground', category: 'Playgrounds', tags: [], description: 'Try CSS against live HTML', keywords: 'css playground live preview flexbox grid',
    render: playground({ js: false, defaults: {
      html: '<div class="grid">\n  <div>1</div><div>2</div><div>3</div>\n  <div>4</div><div>5</div><div>6</div>\n</div>',
      css: '.grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(80px, 1fr));\n  gap: 12px;\n  padding: 16px;\n}\n.grid div {\n  aspect-ratio: 1;\n  display: grid;\n  place-items: center;\n  border-radius: 12px;\n  background: linear-gradient(135deg, #6366f1, #ec4899);\n  color: white;\n  font: 600 20px system-ui;\n}',
    } }),
  },
  {
    id: 'javascript-playground', name: 'JavaScript Playground', category: 'Playgrounds', tags: [], description: 'Run JavaScript with a console, no network access', keywords: 'javascript js playground run console repl',
    render: playground({ html: false, css: false, defaults: {
      html: '',
      js: "// Runs in a sandbox: no network, no extension APIs.\nconst invoices = [\n  { id: 'INV-1', total: 4999, paid: true },\n  { id: 'INV-2', total: 1299, paid: false },\n  { id: 'INV-3', total: 799, paid: false },\n];\nconst due = invoices.filter((i) => !i.paid);\nconsole.log('Unpaid:', due.map((i) => i.id));\nconsole.log('Amount due:', due.reduce((s, i) => s + i.total, 0));\nconsole.table?.(due);\nfetch('https://example.com').catch((e) => console.warn('Network is blocked:', e.message));",
    } }),
  },
  {
    id: 'html-to-pdf', name: 'HTML to PDF', category: 'Formatters', tags: ['html'], description: 'Print sanitized HTML as a PDF via your browser', keywords: 'html pdf print export save',
    render(root, ctx) {
      const frame = h('iframe.pdf-frame', { title: 'Print preview' });
      const size = segmented([['A4', 'A4'], ['Letter', 'Letter']], { value: 'A4', onchange: () => render() });
      const orient = segmented([['portrait', 'Portrait'], ['landscape', 'Landscape']], { value: 'portrait', onchange: () => render() });
      const pane = inputPane({ label: 'HTML', value: ctx.input ?? '<h1 style="color:#4f46e5">Invoice #1042</h1>\n<p>Billed to <b>Ana Silva</b> · 10 Dec 2025</p>\n<table border="1" cellpadding="8" style="border-collapse:collapse;width:100%">\n  <tr><th align="left">Item</th><th>Qty</th><th align="right">Amount</th></tr>\n  <tr><td>Pro plan</td><td align="center">1</td><td align="right">₹4,999</td></tr>\n  <tr><td>Extra seats</td><td align="center">3</td><td align="right">₹1,497</td></tr>\n  <tr><th align="left" colspan="2">Total</th><th align="right">₹6,496</th></tr>\n</table>\n<p style="color:#666">Thank you for your business.</p>', rows: 10, oninput: debounce(() => render(), 300), accept: '.html,.htm' });
      function render() {
        const doc = sanitizeHtml(pane.get());
        const style = doc.createElement('style');
        style.textContent = `@page { size: ${size.value} ${orient.value}; margin: 16mm; } body { font-family: system-ui, sans-serif; }`;
        doc.head.prepend(style);
        frame.srcdoc = `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
      }
      root.append(notice('Scripts, event handlers and frames are removed. Choose "Save as PDF" as the destination in the print dialog.'), pane, options(size, orient, button('Print / Save as PDF', () => frame.contentWindow.print(), { kind: 'primary', iconName: 'download' })), frame);
      render();
    },
  },
];

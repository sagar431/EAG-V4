// Runs inside the manifest "sandbox" page: an opaque origin with no extension APIs.
// The sandbox CSP in manifest.json blocks all network access (connect-src 'none', no remote resources).
// Each run creates a fresh nested frame so state never leaks between runs.

const BRIDGE = `
<script>
(() => {
  const send = (level, args) => {
    const fmt = (v) => {
      if (typeof v === 'string') return v;
      if (v instanceof Error) return v.name + ': ' + v.message;
      try { return JSON.stringify(v, (k, x) => typeof x === 'bigint' ? x.toString() + 'n' : x, 2) ?? String(v); } catch { return String(v); }
    };
    parent.postMessage({ type: 'console', level, args: Array.from(args, fmt) }, '*');
  };
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const orig = console[level];
    console[level] = (...args) => { send(level, args); orig.apply(console, args); };
  }
  console.table = (data) => send('log', [data]);
  window.addEventListener('error', (e) => send('error', [e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')]));
  window.addEventListener('unhandledrejection', (e) => send('error', ['Unhandled rejection: ' + (e.reason && e.reason.message || e.reason)]));
})();
<\/script>`;

let frame;

window.addEventListener('message', (event) => {
  const data = event.data;
  if (event.source === window.parent && data && data.type === 'run') {
    const safeJs = String(data.js || '').replace(/<\/script/gi, '<\\/script');
    const doc = `<!DOCTYPE html><html><head><meta charset="utf-8">${BRIDGE}<style>${String(data.css || '').replace(/<\/style/gi, '<\\/style')}</style></head><body>${data.html || ''}<script>${safeJs}\n<\/script></body></html>`;
    frame?.remove();
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-modals');
    frame.srcdoc = doc;
    document.body.append(frame);
    return;
  }
  if (frame && event.source === frame.contentWindow && data && data.type === 'console') {
    window.parent.postMessage(data, '*');
  }
});

window.parent.postMessage({ type: 'ready' }, '*');

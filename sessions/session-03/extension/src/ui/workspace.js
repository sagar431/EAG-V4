// Labelled controls shared by file and document workspaces.
import { h, download } from './dom.js';
import { input, field, select, button, errorBox } from './components.js';

export function workspace(root) {
  const controls = h('div.options');
  const actions = h('div.row');
  const result = h('div.work-result');
  const status = h('div.meta', { role: 'status' });
  const error = errorBox();
  root.append(controls, actions, error, status, result);
  function add(label, element) {
    element.setAttribute('aria-label', label);
    controls.append(field(label, element));
    return element;
  }
  function safe(fn) {
    return async (...args) => {
      error.clear();
      try {
        await fn(...args);
      } catch (e) {
        error.show(e.message || String(e));
      }
    };
  }
  return {
    controls,
    actions,
    result,
    status,
    error,
    add,
    safe,
    entry: (name, value = '', type = 'text', attrs = {}) => add(name, input({ type, value, ...attrs })),
    choice: (name, values, value) => add(name, select(values, { value })),
    action(name, fn) {
      const b = button(name, safe(fn));
      actions.append(b);
      return b;
    },
  };
}

export function canvasBlob(canvas, type = 'image/png', quality) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
      type,
      quality
    )
  );
}

export async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function saveBlob(blob, name) {
  download(blob, name, blob.type);
}

export function zipFiles(files, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../tools/zip-worker.js', import.meta.url), { type: 'module' });
    function stop() {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    }
    function abort() {
      stop();
      reject(new Error('Cancelled.'));
    }
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) reject(new Error(data.error));
      else resolve(data.zip);
    };
    worker.onerror = (e) => {
      stop();
      reject(new Error(e.message));
    };
    worker.postMessage(files);
  });
}

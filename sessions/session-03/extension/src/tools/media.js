import { h, download } from '../ui/dom.js';
import { fileDrop, button, checkbox, kvTable } from '../ui/components.js';
import { workspace, canvasBlob, loadImage, saveBlob, zipFiles } from '../ui/workspace.js';
import { borderColor, imageMetadata } from '../lib/image.js';

const names = [
  'Screenshot Studio',
  'Image Compressor',
  'Image Converter',
  'Resize & Crop',
  'EXIF Viewer & Remover',
  'Remove Solid Background',
];
const ids = [
  'screenshot-studio',
  'image-compressor',
  'image-converter',
  'resize-crop',
  'exif-viewer',
  'remove-background',
];
const canvas = (width, height) => h('canvas', { width, height });
function surface(img, contextOptions) {
  if (img.width * img.height > 32e6) throw new Error('Choose an image under 32 megapixels.');
  const c = canvas(img.width, img.height);
  c.getContext('2d', contextOptions).drawImage(img, 0, 0);
  return c;
}
function render(root, ctx, mode) {
  let zipJob = new AbortController();
  const w = workspace(root),
    batch = mode >= 1 && mode <= 3;
  let files = [],
    source,
    originalPixels,
    restored,
    view,
    history = [],
    redo = [],
    run = 0,
    outputs = [],
    worker;
  const settings = {},
    entry = (k, v, t, attrs) => (settings[k] = w.entry(k, v, t, attrs)),
    choice = (k, opts, v) => (settings[k] = w.choice(k, opts, v)),
    val = (k) => settings[k].value;
  const preview = h('div.image-preview'),
    results = h('div');
  w.result.append(preview, results);
  if (mode === 0) {
    choice('Annotation', ['Rectangle', 'Arrow', 'Text', 'Highlight', 'Pixelate', 'Crop']);
    entry('Color', '#f15443', 'color');
    entry('Text', 'Note');
  }
  if (mode <= 3) {
    const formats = ['image/png', 'image/jpeg', 'image/webp'];
    if (mode === 2 && canvas(1, 1).toDataURL('image/avif').startsWith('data:image/avif')) formats.push('image/avif');
    choice('Output format', mode === 0 ? formats.slice(0, 2) : formats, mode === 1 ? 'image/webp' : 'image/png');
  }
  if (batch) {
    entry('Quality', 80, 'range', { min: 1, max: 100 });
    entry('JPEG background', '#ffffff', 'color');
    if (mode === 1) {
      entry('Max width', 1920, 'number', { min: 1, max: 12000 });
      entry('Max height', 1920, 'number', { min: 1, max: 12000 });
    }
    if (mode === 2) entry('SVG scale', 1, 'number', { min: 0.1, max: 8, step: 0.1 });
    if (mode === 3) {
      choice('Sizing', ['Percentage', 'Exact pixels', '1:1', '4:3', '16:9', '9:16', 'Story', 'OG 1200×630']);
      entry('Percent', 100, 'number', { min: 1, max: 500 });
      entry('Width', 1200, 'number', { min: 1, max: 12000 });
      entry('Height', 630, 'number', { min: 1, max: 12000 });
      choice('Rotation', ['0', '90', '180', '270']);
      choice('Flip', ['None', 'Horizontal', 'Vertical']);
    }
  }
  if (mode === 5) {
    entry('Background color', '#ffffff', 'color');
    entry('Tolerance', 20, 'range', { min: 0, max: 255 });
    choice('Selection', ['Protect object', 'From edges', 'Global']);
    choice('Preview action', ['Pick background color','Restore object']);
    entry('Restore brush size (px)', 24, 'range', {min:2,max:160});
    settings.smooth = checkbox('Smooth edges', { checked: true });
    w.controls.append(settings.smooth);
  }
  function show(c) {
    view = c;
    preview.replaceChildren(c);
    c.className = 'checkerboard';
    if (mode === 0) annotate(c);
    if (mode === 5)
      c.onclick = (e) => {
        if (val('Preview action') !== 'Pick background color') return;
        const [x, y] = coords(c, e);
        const offset = 4 * (Math.min(c.height - 1, y) * c.width + Math.min(c.width - 1, x));
        const rgb = originalPixels.subarray(offset, offset + 3);
        settings['Background color'].value =
          '#' + [...rgb].map((n) => n.toString(16).padStart(2, '0')).join('');
      };
    if (mode === 5) {
      let last;
      function paint(e) {
        const point = coords(c,e);
        restored ??= canvas(c.width,c.height);
        const radius = Number(val('Restore brush size (px)'))/2;
        // Clip an original-image patch to a round stroke. Keep a separate correction layer for retries.
        for (const target of [restored,c]) {
          const g = target.getContext('2d');
          g.save(); g.beginPath();
          const [x,y] = point, [px,py] = last || point;
          const angle = Math.atan2(y-py,x-px);
          g.arc(x,y,radius,angle-Math.PI/2,angle+Math.PI/2);
          g.arc(px,py,radius,angle+Math.PI/2,angle+3*Math.PI/2);
          g.closePath(); g.clip();
          g.clearRect(0,0,c.width,c.height); g.drawImage(source,0,0); g.restore();
        }
        last = point;
      }
      c.onpointerdown = e => {
        if (val('Preview action') !== 'Restore object') return;
        if (c === source) { w.status.textContent='Remove the background first, then brush over missing details.'; return; }
        c.setPointerCapture(e.pointerId); last=null; paint(e);
      };
      c.onpointermove = e => { if(last) paint(e); };
      c.onpointerup = c.onpointercancel = () => { last=null; };
    }
  }
  function coords(c, e) {
    const b = c.getBoundingClientRect();
    return [
      Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * c.width),
      Math.round(Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) * c.height),
    ];
  }
  function annotate(c) {
    let start;
    c.onpointerdown = (e) => {
      start = coords(c, e);
      c.setPointerCapture(e.pointerId);
    };
    c.onpointercancel = () => (start = null);
    c.onpointerup = (e) => {
      if (!start) return;
      const [x, y] = start,
        [xx, yy] = coords(c, e);
      start = null;
      const l = Math.min(x, xx),
        t = Math.min(y, yy),
        width = Math.abs(xx - x),
        height = Math.abs(yy - y);
      const action = val('Annotation');
      if (action !== 'Text' && !width && !height) return;
      if (['Crop', 'Pixelate'].includes(action) && (!width || !height)) return;
      history.push(c);
      if (history.length > Math.max(1, Math.min(15, Math.floor(32e6 / (c.width * c.height))))) history.shift();
      redo = [];
      let next = surface(c);
      const g = next.getContext('2d');
      g.strokeStyle = g.fillStyle = val('Color');
      g.lineWidth = Math.max(2, c.width / 200);
      if (action === 'Rectangle') g.strokeRect(l, t, width, height);
      if (action === 'Text') {
        g.font = Math.max(18, c.width / 24) + 'px sans-serif';
        g.fillText(val('Text'), x, y);
      }
      if (action === 'Highlight') {
        g.globalAlpha = 0.4;
        g.fillRect(l, t, width, height);
      }
      if (action === 'Arrow') {
        const a = Math.atan2(yy - y, xx - x),
          len = Math.max(12, g.lineWidth * 4);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(xx, yy);
        for (const d of [-0.55, 0.55]) {
          g.moveTo(xx, yy);
          g.lineTo(xx - len * Math.cos(a + d), yy - len * Math.sin(a + d));
        }
        g.stroke();
      }
      if (action === 'Crop') {
        next = canvas(width, height);
        next.getContext('2d').drawImage(c, l, t, width, height, 0, 0, width, height);
      }
      if (action === 'Pixelate') {
        const small = canvas(Math.max(1, Math.floor(width / 16)), Math.max(1, Math.floor(height / 16)));
        small.getContext('2d').drawImage(c, l, t, width, height, 0, 0, small.width, small.height);
        g.imageSmoothingEnabled = false;
        g.drawImage(small, l, t, width, height);
      }
      show(next);
    };
  }
  function cancel() {
    zipJob.abort();
    run++;
    worker?.terminate();
    worker = null;
    w.status.textContent = 'Cancelled';
  }
  ctx.signal?.addEventListener('abort', cancel, { once: true });
  async function load(incoming) {
    cancel();
    const token = run;
    files = batch ? incoming : incoming.slice(0, 1);
    outputs = [];
    history = [];
    redo = [];
    view = source = originalPixels = restored = null;
    results.replaceChildren();
    preview.replaceChildren();
    if (!files.length) return;
    w.status.textContent = files.map((f) => f.name).join(', ');
    if (mode === 4) {
      const file = files[0],
        meta = imageMetadata(new Uint8Array(await file.arrayBuffer()));
      if (token !== run) return;
      results.append(
        kvTable(Object.entries(meta.details)),
        h(
          'p',
          meta.details.GPS ? 'Location warning: this image contains GPS information.' : 'No GPS coordinates reported.'
        ),
        h('p', meta.removed + ' metadata segments removed.'),
        button('Download cleaned image', () =>
          saveBlob(new Blob(meta.parts, { type: meta.mime }), 'clean-' + file.name)
        )
      );
      return;
    }
    const img = await loadImage(files[0]);
    if (token !== run) return;
    source = surface(img, mode === 5 ? { willReadFrequently: true } : undefined);
    if (mode === 5) {
      originalPixels = source.getContext('2d').getImageData(0, 0, source.width, source.height).data;
      settings['Background color'].value = '#' + borderColor(originalPixels,source.width,source.height)
        .map(n => n.toString(16).padStart(2,'0')).join('');
      settings['Preview action'].value = 'Pick background color';
    }
    show(source);
  }
  w.controls.prepend(
    fileDrop({ accept: mode === 4 ? 'image/jpeg,image/png' : 'image/*', multiple: batch, onfiles: w.safe(load) })
  );
  if (mode === 0) {
    w.action('Capture visible tab', async () => {
      let url;
      try {
        url = await chrome.tabs.captureVisibleTab(chrome.windows.WINDOW_ID_CURRENT, { format: 'png' });
      } catch {
        throw new Error(
          'Capture unavailable. Open DevKit with its toolbar button on a regular web page, or load an image.'
        );
      }
      await load([new File([await (await fetch(url)).blob()], 'capture.png', { type: 'image/png' })]);
    });
    w.action('Undo', () => {
      if (history.length) {
        redo.push(view);
        show(history.pop());
      }
    });
    w.action('Redo', () => {
      if (redo.length) {
        history.push(view);
        show(redo.pop());
      }
    });
  }
  if (mode === 5)
    w.action('Remove background', async () => {
      if (!source) throw new Error('Choose an image first.');
      worker?.terminate();
      const token = ++run,
        c = canvas(source.width, source.height),
        g = c.getContext('2d'),
        pixels = originalPixels.slice();
      worker = new Worker(new URL('./background-worker.js', import.meta.url), { type: 'module' });
      const color = val('Background color')
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16));
      worker.onmessage = (e) => {
        if (token !== run) return;
        g.putImageData(new ImageData(e.data, c.width, c.height), 0, 0);
        if (restored) g.drawImage(restored,0,0);
        show(c);
        worker.terminate();
        worker = null;
        w.status.textContent = 'Background removed';
      };
      worker.onerror = () => {
        w.error.show('Image processing failed.');
        worker?.terminate();
        worker = null;
      };
      worker.postMessage(
        {
          pixels,
          width: c.width,
          height: c.height,
          color,
          tolerance: +val('Tolerance'),
          protect: val('Selection') === 'Protect object',
          edges: val('Selection') === 'From edges',
          smooth: settings.smooth.input.checked,
        },
        [pixels.buffer]
      );
      w.status.textContent = 'Processing…';
    });
  if (mode === 0 || mode === 5) {
    w.action('Download image', async () => {
      if (!view) throw new Error('Load an image first.');
      const type = mode === 5 ? 'image/png' : val('Output format');
      saveBlob(await canvasBlob(view, type), 'edited.' + type.split('/')[1]);
    });
    w.action('Copy image', async () => {
      if (!view) throw new Error('Load an image first.');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasBlob(view) })]);
    });
  }
  if (batch) {
    w.action('Process images', async () => {
      if (!files.length) throw new Error('Choose images first.');
      for (const el of Object.values(settings))
        if (!el.value || !el.validity.valid) throw new Error('Check ' + el.getAttribute('aria-label') + '.');
      const token = ++run;
      outputs = [];
      results.replaceChildren();
      for (const [i, file] of files.entries()) {
        if (token !== run || !root.isConnected) return;
        w.status.textContent = 'Processing ' + (i + 1) + ' of ' + files.length;
        const img = await loadImage(file);
        let width = img.width,
          height = img.height,
          sx = 0,
          sy = 0,
          sw = width,
          sh = height,
          angle = 0,
          flip = 'None';
        if (mode === 1) {
          const scale = Math.min(1, +val('Max width') / width, +val('Max height') / height);
          width *= scale;
          height *= scale;
        }
        if (mode === 2 && (/svg/i.test(file.type) || /\.svg$/i.test(file.name))) {
          width *= +val('SVG scale');
          height *= +val('SVG scale');
        }
        if (mode === 3) {
          angle = +val('Rotation');
          flip = val('Flip');
          const sizing = val('Sizing');
          if (sizing === 'Percentage') {
            width *= +val('Percent') / 100;
            height *= +val('Percent') / 100;
          } else if (sizing === 'Exact pixels') {
            width = +val('Width');
            height = +val('Height');
          } else {
            const ratio = {
              '1:1': 1,
              '4:3': 4 / 3,
              '16:9': 16 / 9,
              '9:16': 9 / 16,
              Story: 9 / 16,
              'OG 1200×630': 1200 / 630,
            }[sizing];
            sw = Math.min(width, height * ratio);
            sh = sw / ratio;
            sx = (width - sw) / 2;
            sy = (height - sh) / 2;
            width = sw;
            height = sh;
            if (sizing === 'Story') {
              width = 1080;
              height = 1920;
            }
            if (sizing.startsWith('OG')) {
              width = 1200;
              height = 630;
            }
          }
        }
        width = Math.max(1, Math.round(width));
        height = Math.max(1, Math.round(height));
        if (width * height > 32e6) throw new Error('Output exceeds 32 megapixels. Reduce the dimensions.');
        const c = canvas(angle % 180 ? height : width, angle % 180 ? width : height),
          g = c.getContext('2d'),
          type = val('Output format');
        if (type === 'image/jpeg') {
          g.fillStyle = val('JPEG background');
          g.fillRect(0, 0, c.width, c.height);
        }
        g.translate(c.width / 2, c.height / 2);
        g.rotate((angle * Math.PI) / 180);
        g.scale(flip === 'Horizontal' ? -1 : 1, flip === 'Vertical' ? -1 : 1);
        g.drawImage(img, sx, sy, sw, sh, -width / 2, -height / 2, width, height);
        const blob = await canvasBlob(c, type, +val('Quality') / 100);
        if (token !== run || !root.isConnected) return;
        const name = i + 1 + '-' + file.name.replace(/\.[^.]+$/, '') + '.' + type.split('/')[1];
        outputs.push({ name, blob });
        results.append(
          h(
            'div.block',
            h('strong', name),
            h(
              'p',
              file.size + ' → ' + blob.size + ' bytes · ' + ((1 - blob.size / file.size) * 100).toFixed(1) + '% saved'
            ),
            button('Download', () => saveBlob(blob, name))
          )
        );
        if (!i) {
          const after = await loadImage(blob);
          if (token !== run) return;
          preview.replaceChildren(
            h('figure', img, h('figcaption', 'Original')),
            h('figure', after, h('figcaption', 'Output'))
          );
        }
      }
      w.status.textContent = outputs.length + ' image(s) ready';
    });
    w.action('Download all as ZIP', async () => {
      if (!outputs.length) throw new Error('Process images first.');
      zipJob.abort();
      zipJob = new AbortController();
      download(await zipFiles(outputs, zipJob.signal), 'images.zip', 'application/zip');
    });
  }
  if (batch || mode === 5) w.action('Cancel', cancel);
  if (ctx.inputError) w.error.show(ctx.inputError);
  if (ctx.files) w.safe(load)(ctx.files);
  if (ctx.imageUrl) {
    const loadFromUrl = w.safe(async () => {
      if (!/^(https?:\/\/|data:image\/|blob:)/i.test(ctx.imageUrl)) throw new Error('Choose a local image instead.');
      let blob;
      try {
        const res = await fetch(ctx.imageUrl, { credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw Error();
        blob = await res.blob();
      } catch {
        // Cross-origin images need a per-site permission, which Chrome only grants from a click.
        if (/^https?:/i.test(ctx.imageUrl) && globalThis.chrome?.permissions) {
          const { origin, host } = new URL(ctx.imageUrl);
          w.error.show(`${host} doesn't let other sites read its images.`, button(`Allow DevKit to read images from ${host}`, async () => {
            if (await chrome.permissions.request({ origins: [`${origin}/*`] })) loadFromUrl();
            else w.error.show('Permission was not granted. Save the image to your Mac, then drop the file here.');
          }));
          return;
        }
        throw new Error('This site does not allow DevKit to read the image. Save it locally, then drop it here.');
      }
      await load([new File([blob], 'selected-image.' + (blob.type.split('/')[1] || 'png'), { type: blob.type })]);
    });
    loadFromUrl();
  }
}
export default names.map((name, i) => ({
  id: ids[i],
  name,
  category: 'Images',
  tags: ['image'],
  description: [
    'Capture, annotate and crop the visible page.',
    'Shrink images and compare file sizes.',
    'Convert image files and rasterize SVG.',
    'Crop, resize and rotate a batch.',
    'Inspect camera and location data, then remove metadata.',
    'Remove a chosen color and export transparency.',
  ][i],
  render: (root, ctx) => render(root, ctx, i),
}));

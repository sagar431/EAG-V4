import { h, download } from '../ui/dom.js';
import { button, fileDrop, row } from '../ui/components.js';
import { workspace, loadImage, canvasBlob, zipFiles } from '../ui/workspace.js';
import { pageRanges } from '../lib/pdf.js';

const names = ['Merge PDF', 'Split PDF', 'Organize PDF', 'Images to PDF', 'Watermark & Page Numbers', 'Sign PDF'];
const ids = ['merge-pdf', 'split-pdf', 'organize-pdf', 'images-to-pdf', 'watermark-page-numbers', 'sign-pdf'];
async function thumbnailDoc(file) {
  const pdf = await import('../vendor/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.mjs', import.meta.url).href;
  return pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: true }).promise;
}
async function thumbnail(doc, index, width) {
  const page = await doc.getPage(index + 1),
    base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  const c = h('canvas', { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) });
  await page.render({ canvasContext: c.getContext('2d'), viewport }).promise;
  page.cleanup();
  return c;
}
function render(root, ctx, mode) {
  let zipJob = new AbortController();
  const w = workspace(root),
    images = mode === 3;
  const files = [],
    pages = [],
    list = h(mode === 5 ? 'div' : 'div.pdf-list');
  let loading = false,
    version = 0,
    drag = -1,
    signature,
    drawn = false,
    placement = { x: 0.15, y: 0.15 },
    renderDoc;
  ctx.signal?.addEventListener(
    'abort',
    () => {
      version++;
      zipJob.abort();
      renderDoc?.destroy();
    },
    { once: true }
  );
  const controls = {};
  const entry = (k, v, type = 'text', attrs = {}) => (controls[k] = w.entry(k, v, type, attrs));
  const choice = (k, opts) => (controls[k] = w.choice(k, opts));
  const val = (k) => controls[k].value;
  if (mode === 1) {
    choice('Split by', ['Ranges', 'Every page', 'Every N pages']);
    entry('Ranges', '1-');
    entry('Pages per file', 1, 'number', { min: 1 });
  }
  if (images) {
    choice('Paper', ['A4', 'Letter', 'Fit to image']);
    choice('Orientation', ['Portrait', 'Landscape']);
    entry('Margin (pt)', 24, 'number', { min: 0 });
  }
  if (mode === 4) {
    entry('Watermark', 'DRAFT');
    entry('Opacity', 0.25, 'number', { min: 0, max: 1, step: 0.05 });
    entry('Angle', 35, 'number');
    entry('Font size', 36, 'number', { min: 1 });
    entry('Number format', 'Page {page} of {total}');
    choice('Number position', ['Bottom right', 'Bottom left', 'Top right', 'Top left']);
    entry('Page range', '1-');
  }
  if (mode === 5) {
    choice('Signature source', ['Type', 'Draw', 'Upload']);
    entry('Signature text', 'Your signature');
    entry('Width (% of page)', 30, 'number', { min: 1, max: 100 });
    const pageNo = entry('Page', 1, 'number', { min: 1 });
    pageNo.onchange = w.safe(showSignPage);
    const pad = h('canvas.signature-pad', { width: 500, height: 100, 'aria-label': 'Draw signature' });
    let point = null;
    const pos = (e) => {
      const b = pad.getBoundingClientRect();
      return [((e.clientX - b.left) * pad.width) / b.width, ((e.clientY - b.top) * pad.height) / b.height];
    };
    pad.onpointerdown = (e) => {
      point = pos(e);
      pad.setPointerCapture(e.pointerId);
    };
    pad.onpointerup = pad.onpointercancel = () => {
      point = null;
    };
    pad.onpointermove = (e) => {
      if (!point) return;
      drawn = true;
      const next = pos(e),
        g = pad.getContext('2d');
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(...point);
      g.lineTo(...next);
      g.stroke();
      point = next;
    };
    controls.pad = pad;
    w.controls.append(
      pad,
      button('Clear drawing', () => {
        pad.getContext('2d').clearRect(0, 0, 500, 100);
        drawn = false;
      }),
      fileDrop({
        accept: 'image/png,image/jpeg',
        label: 'Upload signature image',
        onfiles: w.safe(async ([f]) => {
          signature = await loadImage(f);
          controls['Signature source'].value = 'Upload';
        }),
      })
    );
  }
  function reorder(items, a, b) {
    if (loading) return;
    if (a >= 0 && b >= 0 && a !== b) items.splice(b, 0, items.splice(a, 1)[0]);
    draw();
  }
  function draw() {
    if (mode === 5) return;
    const items = mode === 2 ? pages : files;
    list.replaceChildren(
      ...items.map((p, i) => {
        const node = h(
          'div.block',
          {
            draggable: true,
            ondragstart: () => (drag = i),
            ondragover: (e) => e.preventDefault(),
            ondrop: (e) => {
              e.preventDefault();
              reorder(items, drag, i);
              drag = -1;
            },
          },
          p.thumb
            ? h('img', {
                src: p.thumb,
                alt: 'Page ' + (p.index + 1),
                style: { transform: 'rotate(' + p.angle + 'deg)' },
              })
            : null,
          h('strong', p.file?.name ?? 'Page ' + (p.index + 1))
        );
        if (mode === 2 || images || mode === 0)
          node.append(
            row(
              button('↑', () => reorder(items, i, Math.max(0, i - 1))),
              button('↓', () => reorder(items, i, Math.min(items.length - 1, i + 1))),
              button('Delete', () => {
                items.splice(i, 1);
                draw();
              })
            )
          );
        if (mode === 2)
          node.append(
            row(
              button('Rotate', () => {
                p.angle = (p.angle + 90) % 360;
                draw();
              }),
              button('Duplicate', () => {
                pages.splice(i + 1, 0, { ...p });
                draw();
              })
            )
          );
        return node;
      })
    );
  }
  async function showSignPage() {
    if (!renderDoc) return;
    const index = Number(val('Page')) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= renderDoc.numPages)
      throw new Error('Choose a page in the document.');
    const c = await thumbnail(renderDoc, index, 380),
      holder = h('div.signature-page', c);
    const mark = h('span.signature-marker', '✕');
    holder.append(mark);
    function move() {
      mark.style.left = placement.x * 100 + '%';
      mark.style.top = placement.y * 100 + '%';
    }
    holder.onclick = (e) => {
      const b = c.getBoundingClientRect();
      placement = { x: Math.max(0, (e.clientX - b.left) / b.width), y: Math.max(0, (e.clientY - b.top) / b.height) };
      move();
    };
    list.replaceChildren(h('p', 'Click the page to place the signature.'), holder);
    move();
  }
  async function load(incoming) {
    zipJob.abort();
    const run = ++version;
    loading = true;
    try {
      const { PDFDocument } = await import('../vendor/pdf-lib.mjs');
      if (!images && mode !== 0) {
        files.length = pages.length = 0;
        list.replaceChildren();
        await renderDoc?.destroy();
        renderDoc = null;
      }
      for (const file of images || mode === 0 ? incoming : incoming.slice(0, 1)) {
        if (run !== version) return;
        if (images) {
          files.push({ file });
          continue;
        }
        let doc;
        try {
          doc = await PDFDocument.load(await file.arrayBuffer());
        } catch {
          throw new Error('Cannot open this PDF. It may be encrypted or corrupt.');
        }
        if (run !== version) return;
        files.push({ file, doc });
        if (mode === 2 || mode === 5) {
          const next = await thumbnailDoc(file);
          if (run !== version || !root.isConnected) {
            await next.destroy();
            return;
          }
          renderDoc = next;
          if (mode === 5) {
            controls.Page.value = 1;
            await showSignPage();
          } else
            for (let i = 0; i < doc.getPageCount(); i++) {
              if (run !== version || !root.isConnected) return;
              w.status.textContent = 'Loading page ' + (i + 1) + ' of ' + doc.getPageCount();
              const c = await thumbnail(renderDoc, i, 110);
              pages.push({ index: i, angle: 0, thumb: c.toDataURL() });
            }
        }
      }
      draw();
      w.status.textContent = files.length + ' file(s) ready';
    } finally {
      if (run === version) loading = false;
    }
  }
  w.controls.prepend(
    fileDrop({
      accept: images ? 'image/png,image/jpeg,image/webp' : 'application/pdf,.pdf',
      multiple: images || mode === 0,
      onfiles: w.safe(load),
    })
  );
  w.result.append(list);
  async function save() {
    if (loading) throw new Error('Wait for the files to finish loading.');
    if (!files.length) throw new Error('Choose a file first.');
    for (const el of Object.values(controls))
      if (el.validity && (!el.validity.valid || (el.type === 'number' && !el.value)))
        throw new Error('Check ' + el.getAttribute('aria-label') + '.');
    const { PDFDocument, degrees } = await import('../vendor/pdf-lib.mjs'),
      run = ++version;
    const doc = files[0].doc,
      out = await PDFDocument.create();
    async function copy(src, indices, dest) {
      for (const p of await dest.copyPages(src, indices)) dest.addPage(p);
    }
    const check = () => {
      if (run !== version || !root.isConnected) throw new Error('Cancelled.');
    };
    if (mode === 1) {
      const total = doc.getPageCount(),
        n = val('Split by') === 'Every page' ? 1 : Number(val('Pages per file'));
      const groups =
        val('Split by') === 'Ranges'
          ? pageRanges(val('Ranges'), total)
          : Array.from({ length: Math.ceil(total / n) }, (_, i) =>
              Array.from({ length: Math.min(n, total - i * n) }, (_, j) => i * n + j)
            );
      const zip = [];
      for (const [i, g] of groups.entries()) {
        check();
        w.status.textContent = 'Writing part ' + (i + 1);
        const part = await PDFDocument.create();
        await copy(doc, g, part);
        zip.push({ name: 'part-' + (i + 1) + '.pdf', data: await part.save() });
        await new Promise((r) => setTimeout(r, 0));
      }
      check();
      zipJob.abort();
      zipJob = new AbortController();
      download(await zipFiles(zip, zipJob.signal), 'pages.zip', 'application/zip');
      return;
    }
    if (mode === 0)
      for (const { doc: src } of files) {
        check();
        await copy(src, src.getPageIndices(), out);
      }
    if (mode === 2) {
      if (!pages.length) throw new Error('Keep at least one page.');
      for (const p of pages) {
        check();
        const [page] = await out.copyPages(doc, [p.index]);
        page.setRotation(degrees((page.getRotation().angle + p.angle) % 360));
        out.addPage(page);
      }
    }
    if (images)
      for (const [i, { file }] of files.entries()) {
        check();
        w.status.textContent = 'Adding image ' + (i + 1) + ' of ' + files.length;
        const img = await loadImage(file),
          c = h('canvas', { width: img.width, height: img.height });
        c.getContext('2d').drawImage(img, 0, 0);
        const pic = await out.embedPng(await (await canvasBlob(c)).arrayBuffer()),
          m = Number(val('Margin (pt)'));
        let dims = val('Paper') === 'Letter' ? [612, 792] : [595.28, 841.89];
        if (val('Orientation') === 'Landscape') dims.reverse();
        if (val('Paper') === 'Fit to image') dims = [pic.width + 2 * m, pic.height + 2 * m];
        const scale = Math.min((dims[0] - 2 * m) / pic.width, (dims[1] - 2 * m) / pic.height);
        if (scale <= 0) throw new Error('Margins exceed page size.');
        const width = pic.width * scale,
          height = pic.height * scale;
        out.addPage(dims).drawImage(pic, { width, height, x: (dims[0] - width) / 2, y: (dims[1] - height) / 2 });
      }
    const dest = mode >= 4 ? await PDFDocument.load(await files[0].file.arrayBuffer()) : out;
    if (mode === 4) {
      const total = dest.getPageCount();
      const font = await dest.embedFont('Helvetica');
      for (const i of new Set(pageRanges(val('Page range'), total).flat())) {
        const p = dest.getPage(i),
          { width, height } = p.getSize();
        p.drawText(val('Watermark'), {
          x: width * 0.18,
          y: height * 0.45,
          size: +val('Font size'),
          opacity: +val('Opacity'),
          rotate: degrees(+val('Angle')),
        });
        const label = val('Number format')
          .replaceAll('{page}', i + 1)
          .replaceAll('{total}', total);
        p.drawText(label, {
          size: 10,
          font,
          x: val('Number position').endsWith('right') ? width - font.widthOfTextAtSize(label, 10) - 20 : 20,
          y: val('Number position').startsWith('Top') ? height - 24 : 20,
        });
      }
    }
    if (mode === 5) {
      const src = val('Signature source');
      let c = controls.pad;
      if (src === 'Draw' && !drawn) throw new Error('Draw a signature first.');
      if (src === 'Type' && !val('Signature text').trim()) throw new Error('Type a signature first.');
      if (src === 'Type') {
        c = h('canvas', { width: 600, height: 100 });
        const g = c.getContext('2d');
        g.font = 'italic 60px serif';
        g.fillText(val('Signature text'), 4, 75, 590);
      }
      if (src === 'Upload') {
        if (!signature) throw new Error('Upload a signature first.');
        c = h('canvas', { width: signature.width, height: signature.height });
        c.getContext('2d').drawImage(signature, 0, 0);
      }
      const sig = await dest.embedPng(await (await canvasBlob(c)).arrayBuffer()),
        p = dest.getPage(+val('Page') - 1);
      const reference = await renderDoc.getPage(+val('Page')),
        viewport = reference.getViewport({ scale: 1 });
      const vw = viewport.width,
        vh = viewport.height;
      const width = Math.min((vw * Number(val('Width (% of page)'))) / 100, (vh * sig.width) / sig.height),
        height = (width * sig.height) / sig.width;
      const left = Math.min(vw - width, placement.x * vw),
        top = Math.min(vh - height, placement.y * vh);
      const [x, y] = viewport.convertToPdfPoint(left, top + height);
      p.drawImage(sig, { x, y, width, height, rotate: degrees(viewport.rotation) });
    }
    check();
    const bytes = await dest.save();
    check();
    download(bytes, ids[mode] + '.pdf', 'application/pdf');
    w.status.textContent = dest.getPageCount() + ' pages exported';
  }
  w.action(mode === 1 ? 'Download ZIP' : 'Save PDF', save);
  w.action('Cancel', () => {
    version++;
    zipJob.abort();
    loading = false;
    draw();
    w.status.textContent = 'Cancelled';
  });
  if (ctx.files) w.safe(load)(ctx.files);
}
export default names.map((name, i) => ({
  id: ids[i],
  name,
  category: 'PDF',
  tags: i === 3 ? ['image', 'pdf'] : ['pdf'],
  description: [
    'Combine documents in your chosen order.',
    'Export page ranges as separate documents.',
    'Arrange, rotate and duplicate pages.',
    'Lay out images on printable pages.',
    'Stamp selected pages with text and numbering.',
    'Place a visual signature on a page.',
  ][i],
  render: (root, ctx) => render(root, ctx, i),
}));

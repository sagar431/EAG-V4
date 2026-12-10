// Binary helpers: CRC-32, an uncompressed ZIP writer, an ICO encoder and a hex dump/inspector.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Build a ZIP archive (STORE method, no compression). files: [{ name, data: Uint8Array | string }] */
export function createZip(files, date = new Date()) {
  const enc = new TextEncoder();
  const dosTime = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)) & 0xffff;
  const dosDate = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), name, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let o = 0;
  for (const c of all) { out.set(c, o); o += c.length; }
  return out;
}

/** Encode PNG images into a Windows .ico container. images: [{ size, png: Uint8Array }] */
export function createIco(images) {
  const header = new DataView(new ArrayBuffer(6 + 16 * images.length));
  header.setUint16(0, 0, true);
  header.setUint16(2, 1, true);
  header.setUint16(4, images.length, true);
  let offset = 6 + 16 * images.length;
  images.forEach((img, i) => {
    const b = 6 + i * 16;
    header.setUint8(b, img.size >= 256 ? 0 : img.size);
    header.setUint8(b + 1, img.size >= 256 ? 0 : img.size);
    header.setUint8(b + 2, 0);
    header.setUint8(b + 3, 0);
    header.setUint16(b + 4, 1, true);
    header.setUint16(b + 6, 32, true);
    header.setUint32(b + 8, img.png.length, true);
    header.setUint32(b + 12, offset, true);
    offset += img.png.length;
  });
  const out = new Uint8Array(offset);
  out.set(new Uint8Array(header.buffer), 0);
  let o = 6 + 16 * images.length;
  for (const img of images) { out.set(img.png, o); o += img.png.length; }
  return out;
}

export function hexRows(bytes, start, count, width = 16) {
  const rows = [];
  for (let off = start; off < Math.min(bytes.length, start + count * width); off += width) {
    const slice = bytes.subarray(off, Math.min(off + width, bytes.length));
    rows.push({
      offset: off,
      hex: [...slice].map((b) => b.toString(16).padStart(2, '0')),
      ascii: [...slice].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join(''),
    });
  }
  return rows;
}

/** Find all offsets of a byte pattern (hex like "89 50 4e" or text). */
export function findBytes(bytes, query, mode = 'text', limit = 1000) {
  let pattern;
  if (mode === 'hex') {
    const clean = query.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, '');
    if (!clean || clean.length % 2) throw new Error('Enter an even number of hex digits.');
    pattern = Uint8Array.from(clean.match(/../g).map((x) => parseInt(x, 16)));
  } else pattern = new TextEncoder().encode(query);
  if (!pattern.length) return [];
  const out = [];
  outer: for (let i = 0; i <= bytes.length - pattern.length; i++) {
    for (let j = 0; j < pattern.length; j++) if (bytes[i + j] !== pattern[j]) continue outer;
    out.push(i);
    if (out.length >= limit) break;
  }
  return out;
}

export function inspectBytes(bytes, offset) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const avail = bytes.length - offset;
  const get = (n, fn) => (avail >= n ? fn() : '—');
  return {
    'Int8': get(1, () => view.getInt8(offset)),
    'Uint8': get(1, () => view.getUint8(offset)),
    'Int16 LE': get(2, () => view.getInt16(offset, true)),
    'Int16 BE': get(2, () => view.getInt16(offset, false)),
    'Uint16 LE': get(2, () => view.getUint16(offset, true)),
    'Uint16 BE': get(2, () => view.getUint16(offset, false)),
    'Int32 LE': get(4, () => view.getInt32(offset, true)),
    'Int32 BE': get(4, () => view.getInt32(offset, false)),
    'Uint32 LE': get(4, () => view.getUint32(offset, true)),
    'Uint32 BE': get(4, () => view.getUint32(offset, false)),
    'Int64 LE': get(8, () => view.getBigInt64(offset, true).toString()),
    'Uint64 LE': get(8, () => view.getBigUint64(offset, true).toString()),
    'Float32 LE': get(4, () => view.getFloat32(offset, true)),
    'Float64 LE': get(8, () => view.getFloat64(offset, true)),
    'Binary': get(1, () => view.getUint8(offset).toString(2).padStart(8, '0')),
    'UTF-8 char': get(1, () => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, offset + Math.min(4, avail))).slice(0, 1) || '—'; } catch { return '—'; } }),
  };
}

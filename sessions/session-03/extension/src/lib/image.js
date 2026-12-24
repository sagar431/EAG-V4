// Read JPEG marker lengths, preserving the compressed scan verbatim.
function jpegParts(bytes) {
  if (bytes[0] !== 255 || bytes[1] !== 216) throw new Error('Invalid JPEG header.');
  const parts = [];
  let p = 2;
  while (p < bytes.length) {
    const start = p;
    if (bytes[p++] !== 255) throw new Error('Invalid JPEG marker.');
    while (bytes[p] === 255) p++;
    const marker = bytes[p++];
    if (marker === 0xd9) {
      parts.push({ start, end: p, marker });
      return parts;
    }
    const len = bytes[p] * 256 + bytes[p + 1],
      end = p + len;
    if (!(len >= 2 && end <= bytes.length)) throw new Error('Truncated JPEG segment.');
    parts.push({ start, end, marker, data: p + 2 });
    p = end;
    if (marker === 0xda) {
      // Skip stuffed bytes and restart markers inside entropy-coded scan data.
      // Progressive JPEGs can carry more metadata between scans.
      while (p < bytes.length) {
        const next = bytes.indexOf(255, p);
        if (next < 0) throw new Error('Truncated JPEG scan.');
        let code = next + 1;
        while (bytes[code] === 255) code++;
        if (bytes[code] !== 0 && !(bytes[code] >= 0xd0 && bytes[code] <= 0xd7)) {
          p = next;
          break;
        }
        p = code + 1;
      }
      parts.push({ start: end, end: p });
    }
  }
  throw new Error('Truncated JPEG.');
}
function exif(bytes) {
  const result = {},
    view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const le = view.getUint16(0) === 0x4949;
  const u16 = (p) => view.getUint16(p, le),
    u32 = (p) => view.getUint32(p, le);
  if ((!le && u16(0) !== 0x4d4d) || u16(2) !== 42) return result;
  function directory(offset) {
    const entries = new Map(),
      n = u16(offset);
    if (offset + 2 + 12 * n > bytes.length) throw new Error('Invalid EXIF directory.');
    for (let i = 0; i < n; i++) {
      const p = offset + 2 + i * 12,
        tag = u16(p),
        type = u16(p + 2),
        count = u32(p + 4),
        size = { 2: 1, 3: 2, 4: 4, 5: 8 }[type];
      if (!size || count > 4096) continue;
      const at = count * size <= 4 ? p + 8 : u32(p + 8);
      if (at + size * count > bytes.length) continue;
      let value;
      if (type === 2) value = new TextDecoder().decode(bytes.subarray(at, at + count)).replace(/\0.*$/s, '');
      if (type === 3) value = u16(at);
      if (type === 4) value = u32(at);
      if (type === 5) value = Array.from({ length: count }, (_, j) => u32(at + 8 * j) / u32(at + 8 * j + 4));
      entries.set(tag, value);
    }
    return entries;
  }
  const tags = directory(u32(4)),
    camera = tags.get(0x8769) ? directory(tags.get(0x8769)) : new Map();
  Object.assign(result, {
    Make: tags.get(0x010f),
    Camera: tags.get(0x0110),
    Orientation: tags.get(0x0112),
    Date: camera.get(0x9003) || tags.get(0x0132),
    Width: camera.get(0xa002),
    Height: camera.get(0xa003),
  });
  if (tags.has(0x8825)) {
    const gps = directory(tags.get(0x8825));
    const degrees = (a) => (a?.length === 3 ? a[0] + a[1] / 60 + a[2] / 3600 : NaN);
    result.GPS = 'GPS metadata present';
    const lat = degrees(gps.get(2)),
      lon = degrees(gps.get(4));
    if (Number.isFinite(lat) && Number.isFinite(lon))
      result.GPS = [gps.get(1) === 'S' ? -lat : lat, gps.get(3) === 'W' ? -lon : lon].join(', ');
  }
  return result;
}
export function imageMetadata(bytes) {
  if (bytes[0] === 137) {
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    if (!sig.every((v, i) => bytes[i] === v)) throw new Error('Invalid PNG header.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
      keep = [bytes.subarray(0, 8)];
    let p = 8,
      removed = 0;
    while (p + 12 <= bytes.length) {
      const end = p + 12 + view.getUint32(p),
        type = String.fromCharCode(...bytes.subarray(p + 4, p + 8));
      if (end > bytes.length) throw new Error('Truncated PNG chunk.');
      if (['tEXt', 'zTXt', 'iTXt', 'eXIf'].includes(type)) removed++;
      else keep.push(bytes.subarray(p, end));
      if (type === 'IEND')
        return {
          details: { Width: view.getUint32(16), Height: view.getUint32(20) },
          parts: keep,
          removed,
          mime: 'image/png',
        };
      p = end;
    }
    throw new Error('Missing PNG end chunk.');
  }
  const parts = [bytes.subarray(0, 2)],
    details = {};
  let removed = 0;
  for (const { marker, start, end, data } of jpegParts(bytes)) {
    if (marker === 0xe1 || marker === 0xed) {
      removed++;
      if (marker === 0xe1 && String.fromCharCode(...bytes.subarray(data, data + 6)) === 'Exif\0\0')
        Object.assign(details, exif(bytes.subarray(data + 6, end)));
    } else {
      parts.push(bytes.subarray(start, end));
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        details.Height = bytes[data + 1] * 256 + bytes[data + 2];
        details.Width = bytes[data + 3] * 256 + bytes[data + 4];
      }
    }
  }
  return { details, parts, removed, mime: 'image/jpeg' };
}
export function eraseBackground(data, width, height, color, tolerance, edges, smooth) {
  const count = width * height,
    seen = new Uint8Array(count),
    queue = edges ? new Uint32Array(count) : null;
  let tail = 0;
  function visit(i) {
    if (seen[i]) return;
    seen[i] = 1;
    const offset = 4 * i,
      d = Math.max(...color.map((v, k) => Math.abs(data[offset + k] - v)));
    if (d > tolerance + (smooth ? 12 : 0)) return;
    data[offset + 3] = d <= tolerance ? 0 : Math.round((data[offset + 3] * (d - tolerance)) / 12);
    if (edges) queue[tail++] = i;
  }
  if (!edges) {
    for (let i = 0; i < count; i++) visit(i);
    return;
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit(count - width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    if (i % width) visit(i - 1);
    if (i % width < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i + width < count) visit(i + width);
  }
}

// Estimate a solid backdrop from the most frequent color bin along the perimeter.
export function borderColor(data, width, height) {
  const bins = new Map();
  function sample(i) {
    const at = i * 4;
    if (data[at + 3] < 128) return;
    const [r, g, b] = data.subarray(at, at + 3);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) || [0, 0, 0, 0];
    bin[0]++; bin[1] += r; bin[2] += g; bin[3] += b;
    bins.set(key, bin);
  }
  for (let x = 0; x < width; x++) { sample(x); if (height > 1) sample((height-1)*width+x); }
  for (let y = 1; y < height-1; y++) { sample(y*width); if (width > 1) sample(y*width+width-1); }
  let best = [1, 255, 255, 255];
  for (const bin of bins.values()) if (bin[0] >= best[0]) best = bin;
  return best.slice(1).map(sum => Math.round(sum/best[0]));
}

// Shrink the background candidate mask before flooding from the border.
// Restore its outer boundary afterward, without flooding through narrow breaks in an object.
export function removeBackdrop(data, width, height, color, tolerance, smooth) {
  const count = width * height;
  const radius = Math.max(1, Math.min(10, Math.round(Math.min(width,height)/100)));
  const dist = new Uint8Array(count);
  const queue = new Uint32Array(count);
  let head = 0, tail = 0;
  function difference(i) {
    const p = i*4;
    return Math.max(Math.abs(data[p]-color[0]), Math.abs(data[p+1]-color[1]), Math.abs(data[p+2]-color[2]));
  }
  for (let i=0; i<count; i++) dist[i] = data[i*4+3] && difference(i)>tolerance ? 0 : radius+1;
  for (let i=0; i<count; i++) {
    if (i%width) dist[i]=Math.min(dist[i],dist[i-1]+1);
    if (i>=width) dist[i]=Math.min(dist[i],dist[i-width]+1);
  }
  for (let i=count-1; i>=0; i--) {
    if (i%width<width-1) dist[i]=Math.min(dist[i],dist[i+1]+1);
    if (i+width<count) dist[i]=Math.min(dist[i],dist[i+width]+1);
  }
  function visit(i, threshold) {
    if (dist[i]===255 || dist[i]<=threshold) return;
    dist[i]=255;queue[tail++]=i;
  }
  function neighbors(i,threshold) {
    if (i%width) visit(i-1,threshold);
    if (i%width<width-1) visit(i+1,threshold);
    if (i>=width) visit(i-width,threshold);
    if (i+width<count) visit(i+width,threshold);
  }
  for(let x=0;x<width;x++){visit(x,radius);visit(count-width+x,radius);}
  for(let y=0;y<height;y++){visit(y*width,radius);visit(y*width+width-1,radius);}
  while(head<tail) neighbors(queue[head++],radius);
  head=0;
  for(let step=0;step<radius;step++){
    const end=tail;
    while(head<end) neighbors(queue[head++],0);
  }
  for(let i=0;i<count;i++){
    if(dist[i]===255){data[i*4+3]=0;continue;}
    if(!smooth || dist[i]!==0) continue;
    const outside=(i%width && dist[i-1]===255) || (i%width<width-1 && dist[i+1]===255) ||
      (i>=width && dist[i-width]===255) || (i+width<count && dist[i+width]===255);
    if(outside) data[i*4+3]=Math.round(data[i*4+3]*Math.min(1,(difference(i)-tolerance)/12));
  }
}

// PNG بسيط: فك وتركيب من غير أي مكتبات — بيعتمد على DecompressionStream/CompressionStream.
// بيفك: RGB · RGBA · رمادي · palette (بعمق ٤ و٨) · interlaced (Adam7).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

/** بيفك صورة PNG لـ RGBA. بيرجع { width, height, rgba }. */
export async function decodePng(bytes) {
  const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let off = 8;
  let width = 0;
  let height = 0;
  let depth = 8;
  let colorType = 6;
  let interlace = 0;
  let palette = null;
  let trns = null;
  const idat = [];
  while (off + 8 <= src.length) {
    const len = u32(src, off);
    const type = String.fromCharCode(src[off + 4], src[off + 5], src[off + 6], src[off + 7]);
    const data = src.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = u32(data, 0);
      height = u32(data, 4);
      depth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!width || !height) throw new Error('png: no header');

  const total = idat.reduce((n, c) => n + c.length, 0);
  const packed = new Uint8Array(total);
  let p = 0;
  for (const c of idat) {
    packed.set(c, p);
    p += c.length;
  }
  const raw = await inflate(packed);

  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error('png: color type');
  const bpp = Math.max(1, Math.ceil((channels * depth) / 8));
  const out = new Uint8Array(width * height * 4);

  const passes = interlace ? ADAM7 : [[0, 0, 1, 1]];
  let pos = 0;
  for (const [x0, y0, dx, dy] of passes) {
    const pw = Math.ceil((width - x0) / dx);
    const ph = Math.ceil((height - y0) / dy);
    if (pw <= 0 || ph <= 0) continue;
    const stride = Math.ceil((pw * channels * depth) / 8);
    let prev = new Uint8Array(stride);
    for (let y = 0; y < ph; y += 1) {
      const filter = raw[pos];
      pos += 1;
      const line = raw.subarray(pos, pos + stride);
      pos += stride;
      const cur = new Uint8Array(stride);
      for (let i = 0; i < stride; i += 1) {
        const a = i >= bpp ? cur[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        let v = line[i];
        if (filter === 1) v += a;
        else if (filter === 2) v += b;
        else if (filter === 3) v += (a + b) >> 1;
        else if (filter === 4) v += paeth(a, b, c);
        cur[i] = v & 0xff;
      }
      prev = cur;
      // نفك الصف لـ RGBA
      const y2 = y0 + y * dy;
      for (let x = 0; x < pw; x += 1) {
        const x2 = x0 + x * dx;
        const o = (y2 * width + x2) * 4;
        let r = 0;
        let g = 0;
        let b = 0;
        let al = 255;
        if (colorType === 3) {
          let idx;
          if (depth === 8) idx = cur[x];
          else if (depth === 4) idx = (cur[x >> 1] >> (x & 1 ? 0 : 4)) & 0x0f;
          else idx = (cur[x >> 3] >> (7 - (x & 7))) & 1;
          r = palette[idx * 3];
          g = palette[idx * 3 + 1];
          b = palette[idx * 3 + 2];
          if (trns && idx < trns.length) al = trns[idx];
        } else if (colorType === 0) {
          r = g = b = cur[x];
          if (trns && r === trns[1]) al = 0;
        } else if (colorType === 4) {
          r = g = b = cur[x * 2];
          al = cur[x * 2 + 1];
        } else if (colorType === 2) {
          r = cur[x * 3];
          g = cur[x * 3 + 1];
          b = cur[x * 3 + 2];
        } else {
          r = cur[x * 4];
          g = cur[x * 4 + 1];
          b = cur[x * 4 + 2];
          al = cur[x * 4 + 3];
        }
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = b;
        out[o + 3] = al;
      }
    }
  }
  return { width, height, rgba: out };
}

/** بيركب PNG من RGBA. */
export async function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // مفيش فلتر
    raw.set(rgba.subarray(y * stride, y * stride + stride), y * (stride + 1) + 1);
  }
  const idat = await deflate(raw);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((n, c) => n + c.length, 0);
  const png = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    png.set(part, at);
    at += part.length;
  }
  return png;
}

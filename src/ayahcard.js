// كارت «آية اليوم»: صورة مصحف بتتولّد لحظيًا — خلفية غامقة، إطار ذهبي، ونص الآية العثماني.
// مفيش أي مكتبة رسم: كل حاجة بكسلات محسوبة هنا + فك وتركيب PNG من png.js.
import { decodePng, encodePng } from './png.js';
import { LABEL_CELL, LABEL_SHEET_B64 } from './labels.js';

const PAD = 70;
const TOP = 88;
const GAP = 40;
const BOTTOM = 44;
const GOLD = [212, 175, 55];
const AYAH_GOLD = [240, 222, 170];

let labelSheet = null;

function base64Bytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function getLabelSheet() {
  if (!labelSheet) labelSheet = await decodePng(base64Bytes(LABEL_SHEET_B64));
  return labelSheet;
}

/** أول صف/آخر صف فيه بكسلات مش شفافة — بنقص الفراغ الميت حوالين الآية. */
function alphaBounds(img) {
  const { width, height, rgba } = img;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: width, h: height };
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function blend(dst, i, r, g, b, a) {
  if (a <= 0) return;
  const inv = 1 - a;
  dst[i] = Math.round(dst[i] * inv + r * a);
  dst[i + 1] = Math.round(dst[i + 1] * inv + g * a);
  dst[i + 2] = Math.round(dst[i + 2] * inv + b * a);
  dst[i + 3] = 255;
}

/** خلفية الكارت: أسود بلمسة ذهبية في النص + خطوط قطرية خفيفة + إطار مزدوج وزخارف أركان. */
function drawBackground(w, h) {
  const px = new Uint8Array(w * h * 4);
  const cx = w / 2;
  const cy = h / 2;
  const rx = w * 0.58;
  const ry = h * 0.72;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy));
      const glow = Math.max(0, 1 - d);
      const g = glow * glow * 0.15;
      px[i] = Math.round(8 * (1 - g) + GOLD[0] * g);
      px[i + 1] = Math.round(9 * (1 - g) + GOLD[1] * g);
      px[i + 2] = Math.round(12 * (1 - g) + GOLD[2] * g);
      px[i + 3] = 255;
      if ((x + y) % 44 === 0) blend(px, i, GOLD[0], GOLD[1], GOLD[2], 0.035);
    }
  }

  const line = (x0, y0, x1, y1, alpha, thick) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
    for (let s = 0; s <= steps; s += 1) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps);
      const y = Math.round(y0 + ((y1 - y0) * s) / steps);
      for (let t = 0; t < thick; t += 1) {
        for (let u = 0; u < thick; u += 1) {
          const px2 = x + t;
          const py = y + u;
          if (px2 < 0 || py < 0 || px2 >= w || py >= h) continue;
          blend(px, (py * w + px2) * 4, GOLD[0], GOLD[1], GOLD[2], alpha);
        }
      }
    }
  };

  // إطار مزدوج
  const o = 28;
  line(o, o, w - o, o, 1, 3);
  line(o, h - o - 2, w - o, h - o - 2, 1, 3);
  line(o, o, o, h - o, 1, 3);
  line(w - o - 2, o, w - o - 2, h - o, 1, 3);
  const i2 = 46;
  line(i2, i2, w - i2, i2, 0.42, 1);
  line(i2, h - i2 - 1, w - i2, h - i2 - 1, 0.42, 1);
  line(i2, i2, i2, h - i2, 0.42, 1);
  line(w - i2 - 1, i2, w - i2 - 1, h - i2, 0.42, 1);

  // زخارف الأركان (معين صغير)
  const diamond = (cxp, cyp) => {
    for (let dy = -15; dy <= 15; dy += 1) {
      const half = 15 - Math.abs(dy);
      for (let dx = -half; dx <= half; dx += 1) {
        const px2 = cxp + dx;
        const py = cyp + dy;
        if (px2 < 0 || py < 0 || px2 >= w || py >= h) continue;
        blend(px, (py * w + px2) * 4, GOLD[0], GOLD[1], GOLD[2], 1);
      }
    }
  };
  diamond(28, 28);
  diamond(w - 29, 28);
  diamond(28, h - 29);
  diamond(w - 29, h - 29);
  return px;
}

/**
 * بيركب كارت الآية. ayahPng = بايتات صورة الآية العثمانية من الـCDN.
 * surahIndex = رقم السورة - 1 (لشريحة اسم السورة).
 */
export async function buildAyahCard(ayahPng, surahIndex) {
  const src = await decodePng(ayahPng);
  const box = alphaBounds(src);
  const aw = box.w;
  const ah = box.h;

  const sheet = await getLabelSheet();
  const { w: cellW, h: cellH, cols } = LABEL_CELL;
  const index = Math.max(0, Math.min(LABEL_CELL.count - 1, Number(surahIndex) || 0));
  const cellX = (index % cols) * cellW;
  const cellY = Math.floor(index / cols) * cellH;

  const w = aw + PAD * 2;
  const h = TOP + ah + GAP + cellH + BOTTOM + PAD;
  const px = drawBackground(w, h);

  // نص الآية: بناخد الشفافية بس ونلوّنها ذهبي — نفس المقاس، مفيش أي تكبير أو تطويل
  const offX = PAD;
  const offY = TOP;
  for (let y = 0; y < ah; y += 1) {
    for (let x = 0; x < aw; x += 1) {
      const a = src.rgba[((y + box.y) * src.width + (x + box.x)) * 4 + 3] / 255;
      if (a <= 0) continue;
      blend(px, ((y + offY) * w + (x + offX)) * 4, AYAH_GOLD[0], AYAH_GOLD[1], AYAH_GOLD[2], a);
    }
  }

  // اسم السورة من الشريحة
  const lx = Math.round((w - cellW) / 2);
  const ly = TOP + ah + GAP;
  for (let y = 0; y < cellH; y += 1) {
    for (let x = 0; x < cellW; x += 1) {
      const s = ((cellY + y) * sheet.width + (cellX + x)) * 4;
      const a = sheet.rgba[s + 3] / 255;
      if (a <= 0) continue;
      const px2 = lx + x;
      const py = ly + y;
      if (px2 < 0 || py < 0 || px2 >= w || py >= h) continue;
      blend(px, (py * w + px2) * 4, GOLD[0], GOLD[1], GOLD[2], a);
    }
  }

  // فاصل رفيع قصير تحت الاسم
  const dy = ly + cellH + 18;
  for (let x = Math.round(w / 2) - 64; x <= Math.round(w / 2) + 64; x += 1) {
    if (x < 0 || x >= w || dy >= h) continue;
    blend(px, (dy * w + x) * 4, GOLD[0], GOLD[1], GOLD[2], 0.4);
  }

  return encodePng(w, h, px);
}

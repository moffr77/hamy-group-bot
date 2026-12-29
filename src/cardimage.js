// صورة كارت النجم: بنرسمها بنفسنا (PNG) عشان الكارت ينزل بصورة مش نص بس.
// مفيش صور لاعبين حقيقية في المشروع، والرسم ده بيحافظ على اللغز:
// صورة ظل + لون الدرجة + نقط بعدد الحروف، والاسم مايظهرش في الصورة خالص.
import { encodePng } from './png.js';

const ACCENT = {
  common: [56, 176, 92],
  rare: [58, 120, 224],
  legend: [222, 168, 40],
};

const W = 640;
const H = 400;

export async function cardImage({ rarity = 'common', letters = 0 } = {}) {
  const [ar_, ag, ab] = ACCENT[rarity] || ACCENT.common;
  const px = new Uint8Array(W * H * 4);

  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
    px[i + 3] = a;
  };

  // خلفية متدرجة: لون الدرجة فوق، وغمقان تحت.
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = Math.round(ar_ * (0.42 - 0.3 * t) + 14);
    const g = Math.round(ag * (0.42 - 0.3 * t) + 14);
    const b = Math.round(ab * (0.42 - 0.3 * t) + 18);
    for (let x = 0; x < W; x++) set(x, y, r, g, b);
  }

  // إطار بلون الدرجة.
  const frame = 7;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const edge = x < frame || y < frame || x >= W - frame || y >= H - frame;
      if (edge) set(x, y, ar_, ag, ab);
    }
  }

  // ظل اللاعب: راس + كتفين، بلون فاتح.
  const skin = [232, 234, 240];
  const cx = W / 2;
  const headR = 58;
  const headY = 138;
  for (let y = headY - headR; y <= headY + headR; y++) {
    for (let x = cx - headR; x <= cx + headR; x++) {
      const dx = x - cx;
      const dy = y - headY;
      if (dx * dx + dy * dy <= headR * headR) set(x, y, ...skin);
    }
  }
  const shY = 372;
  const shRx = 132;
  const shRy = 150;
  for (let y = 212; y < 316; y++) {
    const dy = (y - shY) / shRy;
    const inside = 1 - dy * dy;
    if (inside <= 0) continue;
    const half = shRx * Math.sqrt(inside);
    for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) set(x, y, ...skin);
  }

  // نقط بعدد حروف الاسم — بدل ما نكتب حروف عربي في صورة.
  const n = Math.max(0, Math.min(24, Number(letters) || 0));
  if (n > 0) {
    const dotR = 6;
    const gap = 20;
    const totalW = (n - 1) * gap;
    const startX = Math.round(cx - totalW / 2);
    const dotY = 352;
    for (let k = 0; k < n; k++) {
      const dx0 = startX + k * gap;
      for (let y = dotY - dotR; y <= dotY + dotR; y++) {
        for (let x = dx0 - dotR; x <= dx0 + dotR; x++) {
          const dx = x - dx0;
          const dy = y - dotY;
          if (dx * dx + dy * dy <= dotR * dotR) set(x, y, ar_, ag, ab);
        }
      }
    }
  }

  return encodePng(W, H, px);
}

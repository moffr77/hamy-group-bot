import { ar } from './voice.js';
import { card, btn, backRow, pairs } from './theme.js';

// القرآن: السور كملف صوتي (مش بث في الكول — تيليجرام مش بيسمح لبوت يبث صوت)،
// وآية اليوم، والبحث بالكلمة. النص والصوت من شبكة قرآن المجانية، ومفيش أي ملف صوتي في الريبو.

export const SURAHS = [
  { n: 1, name: 'الفاتحة', ayat: 7 }, { n: 2, name: 'البقرة', ayat: 286 }, { n: 3, name: 'آل عمران', ayat: 200 },
  { n: 4, name: 'النساء', ayat: 176 }, { n: 5, name: 'المائدة', ayat: 120 }, { n: 6, name: 'الأنعام', ayat: 165 },
  { n: 7, name: 'الأعراف', ayat: 206 }, { n: 8, name: 'الأنفال', ayat: 75 }, { n: 9, name: 'التوبة', ayat: 129 },
  { n: 10, name: 'يونس', ayat: 109 }, { n: 11, name: 'هود', ayat: 123 }, { n: 12, name: 'يوسف', ayat: 111 },
  { n: 13, name: 'الرعد', ayat: 43 }, { n: 14, name: 'إبراهيم', ayat: 52 }, { n: 15, name: 'الحجر', ayat: 99 },
  { n: 16, name: 'النحل', ayat: 128 }, { n: 17, name: 'الإسراء', ayat: 111 }, { n: 18, name: 'الكهف', ayat: 110 },
  { n: 19, name: 'مريم', ayat: 98 }, { n: 20, name: 'طه', ayat: 135 }, { n: 21, name: 'الأنبياء', ayat: 112 },
  { n: 22, name: 'الحج', ayat: 78 }, { n: 23, name: 'المؤمنون', ayat: 118 }, { n: 24, name: 'النور', ayat: 64 },
  { n: 25, name: 'الفرقان', ayat: 77 }, { n: 26, name: 'الشعراء', ayat: 227 }, { n: 27, name: 'النمل', ayat: 93 },
  { n: 28, name: 'القصص', ayat: 88 }, { n: 29, name: 'العنكبوت', ayat: 69 }, { n: 30, name: 'الروم', ayat: 60 },
  { n: 31, name: 'لقمان', ayat: 34 }, { n: 32, name: 'السجدة', ayat: 30 }, { n: 33, name: 'الأحزاب', ayat: 73 },
  { n: 34, name: 'سبأ', ayat: 54 }, { n: 35, name: 'فاطر', ayat: 45 }, { n: 36, name: 'يس', ayat: 83 },
  { n: 37, name: 'الصافات', ayat: 182 }, { n: 38, name: 'ص', ayat: 88 }, { n: 39, name: 'الزمر', ayat: 75 },
  { n: 40, name: 'غافر', ayat: 85 }, { n: 41, name: 'فصلت', ayat: 54 }, { n: 42, name: 'الشورى', ayat: 53 },
  { n: 43, name: 'الزخرف', ayat: 89 }, { n: 44, name: 'الدخان', ayat: 59 }, { n: 45, name: 'الجاثية', ayat: 37 },
  { n: 46, name: 'الأحقاف', ayat: 35 }, { n: 47, name: 'محمد', ayat: 38 }, { n: 48, name: 'الفتح', ayat: 29 },
  { n: 49, name: 'الحجرات', ayat: 18 }, { n: 50, name: 'ق', ayat: 45 }, { n: 51, name: 'الذاريات', ayat: 60 },
  { n: 52, name: 'الطور', ayat: 49 }, { n: 53, name: 'النجم', ayat: 62 }, { n: 54, name: 'القمر', ayat: 55 },
  { n: 55, name: 'الرحمن', ayat: 78 }, { n: 56, name: 'الواقعة', ayat: 96 }, { n: 57, name: 'الحديد', ayat: 29 },
  { n: 58, name: 'المجادلة', ayat: 22 }, { n: 59, name: 'الحشر', ayat: 24 }, { n: 60, name: 'الممتحنة', ayat: 13 },
  { n: 61, name: 'الصف', ayat: 14 }, { n: 62, name: 'الجمعة', ayat: 11 }, { n: 63, name: 'المنافقون', ayat: 11 },
  { n: 64, name: 'التغابن', ayat: 18 }, { n: 65, name: 'الطلاق', ayat: 12 }, { n: 66, name: 'التحريم', ayat: 12 },
  { n: 67, name: 'الملك', ayat: 30 }, { n: 68, name: 'القلم', ayat: 52 }, { n: 69, name: 'الحاقة', ayat: 52 },
  { n: 70, name: 'المعارج', ayat: 44 }, { n: 71, name: 'نوح', ayat: 28 }, { n: 72, name: 'الجن', ayat: 28 },
  { n: 73, name: 'المزمل', ayat: 20 }, { n: 74, name: 'المدثر', ayat: 56 }, { n: 75, name: 'القيامة', ayat: 40 },
  { n: 76, name: 'الإنسان', ayat: 31 }, { n: 77, name: 'المرسلات', ayat: 50 }, { n: 78, name: 'النبأ', ayat: 40 },
  { n: 79, name: 'النازعات', ayat: 46 }, { n: 80, name: 'عبس', ayat: 42 }, { n: 81, name: 'التكوير', ayat: 29 },
  { n: 82, name: 'الانفطار', ayat: 19 }, { n: 83, name: 'المطففين', ayat: 36 }, { n: 84, name: 'الانشقاق', ayat: 25 },
  { n: 85, name: 'البروج', ayat: 22 }, { n: 86, name: 'الطارق', ayat: 17 }, { n: 87, name: 'الأعلى', ayat: 19 },
  { n: 88, name: 'الغاشية', ayat: 26 }, { n: 89, name: 'الفجر', ayat: 30 }, { n: 90, name: 'البلد', ayat: 20 },
  { n: 91, name: 'الشمس', ayat: 15 }, { n: 92, name: 'الليل', ayat: 21 }, { n: 93, name: 'الضحى', ayat: 11 },
  { n: 94, name: 'الشرح', ayat: 8 }, { n: 95, name: 'التين', ayat: 8 }, { n: 96, name: 'العلق', ayat: 19 },
  { n: 97, name: 'القدر', ayat: 5 }, { n: 98, name: 'البينة', ayat: 8 }, { n: 99, name: 'الزلزلة', ayat: 8 },
  { n: 100, name: 'العاديات', ayat: 11 }, { n: 101, name: 'القارعة', ayat: 11 }, { n: 102, name: 'التكاثر', ayat: 8 },
  { n: 103, name: 'العصر', ayat: 3 }, { n: 104, name: 'الهمزة', ayat: 9 }, { n: 105, name: 'الفيل', ayat: 5 },
  { n: 106, name: 'قريش', ayat: 4 }, { n: 107, name: 'الماعون', ayat: 7 }, { n: 108, name: 'الكوثر', ayat: 3 },
  { n: 109, name: 'الكافرون', ayat: 6 }, { n: 110, name: 'النصر', ayat: 3 }, { n: 111, name: 'المسد', ayat: 5 },
  { n: 112, name: 'الإخلاص', ayat: 4 }, { n: 113, name: 'الفلق', ayat: 5 }, { n: 114, name: 'الناس', ayat: 6 },
];

// أول صفحة في المصحف المدني لكل سورة (604 صفحة، رواية حفص).
export const SURAH_START_PAGE = [
  1, 2, 50, 77, 106, 128, 151, 177, 187, 208,
  221, 235, 249, 255, 262, 267, 282, 293, 305, 312,
  322, 332, 342, 350, 359, 367, 377, 385, 396, 404,
  411, 415, 418, 428, 434, 440, 446, 453, 458, 467,
  477, 483, 489, 496, 499, 502, 507, 511, 515, 518,
  520, 523, 526, 528, 531, 534, 537, 542, 545, 549,
  551, 553, 554, 556, 558, 560, 562, 564, 566, 568,
  570, 572, 574, 575, 577, 578, 580, 582, 583, 585,
  586, 587, 587, 589, 590, 591, 591, 592, 593, 594,
  595, 595, 596, 596, 597, 597, 598, 598, 599, 599,
  600, 600, 601, 601, 601, 602, 602, 602, 603, 603,
  603, 604, 604, 604
];

export const PAGE_COUNT = 604;

/** أول صفحة فيها السورة. */
export function pageForSurah(n) {
  const i = Math.max(1, Math.min(114, Number(n) || 1)) - 1;
  return SURAH_START_PAGE[i] || 1;
}

/** السور اللي على الصفحة دي (اللي بتبدأ فيها + اللي شغالة). */
export function surahsOnPage(page) {
  const p = Math.max(1, Math.min(PAGE_COUNT, Number(page) || 1));
  const out = [];
  for (let i = 0; i < 114; i += 1) {
    const from = SURAH_START_PAGE[i];
    const to = i < 113 ? SURAH_START_PAGE[i + 1] - 1 : PAGE_COUNT;
    if (p >= from && p <= to) out.push(SURAHS[i].name);
  }
  return out;
}

/** أول سورة على الصفحة (للصوت والزخرفة). */
export function surahNumberOnPage(page) {
  const p = Math.max(1, Math.min(PAGE_COUNT, Number(page) || 1));
  let n = 1;
  for (let i = 0; i < 114; i += 1) if (SURAH_START_PAGE[i] <= p) n = i + 1;
  return n;
}

/** روابط صورة الصفحة: مصحف المدينة 604 صفحة، نسخة داكنة على مقاس البوت. */
export function pageImageUrls(page) {
  const p = Math.max(1, Math.min(PAGE_COUNT, Number(page) || 1));
  return [
    `https://raw.githubusercontent.com/SakinaDevGroup/mushaf-madani-cdn/main/dark/p${p}.png`,
    `https://cdn.jsdelivr.net/gh/SakinaDevGroup/mushaf-madani-cdn@main/dark/p${p}.png`,
  ];
}

/** كابشن الصفحة: رقم الصفحة والجزء واسم السورة. */
export function pageCaption(page) {
  const p = Math.max(1, Math.min(PAGE_COUNT, Number(page) || 1));
  const names = surahsOnPage(p);
  const part = Math.min(30, Math.max(1, Math.ceil(p / 20.14)));
  const head = names.length ? `سورة ${names.join(' و ')}` : 'المصحف';
  return `${head}\nصفحة ${p} من ${PAGE_COUNT} · الجزء ${part}`;
}

/** أزرار التنقل بين صفحات المصحف. */
export function pageKeyboard(page, back = 'c:main') {
  const p = Math.max(1, Math.min(PAGE_COUNT, Number(page) || 1));
  const rows = [];
  const row = [];
  if (p < PAGE_COUNT) row.push({ text: '⬅️ الصفحة اللي بعد', callback_data: `q:pg:${p + 1}` });
  if (p > 1) row.push({ text: 'الصفحة اللي قبل ➡️', callback_data: `q:pg:${p - 1}` });
  if (row.length) rows.push(row);
  rows.push([
    { text: '🔊 صوت السورة', callback_data: `q:snd:${p}` },
    { text: '🔎 السورة', callback_data: 'q:p:0' },
  ]);
  rows.push([{ text: '🏠 رجوع', callback_data: back }]);
  return { inline_keyboard: rows };
}

export const TOTAL_AYAT = 6236;
const AUDIO = (n) => `https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/${n}.mp3`;
const API = 'https://api.alquran.cloud/v1';
const MAX_URL_BYTES = 20 * 1024 * 1024; // تيليجرام بيسحب الملف من اللينك لحد 20 ميجا بس
const PER_PAGE = 10;

export function surahByNumber(n) {
  return SURAHS.find((s) => s.n === Number(n)) || null;
}

export function surahPage(page = 0) {
  const start = page * PER_PAGE;
  return SURAHS.slice(start, start + PER_PAGE);
}

export function surahKeyboard(page = 0, back = 'c:main') {
  const slice = surahPage(page);
  const rows = pairs(slice.map((s) => btn(`${ar(s.n)}. ${s.name}`, `q:${s.n}`)));
  rows.push([btn('🌅 آية اليوم', 'q:ayah'), btn('🔎 بحث بالكلمة', 'q:search')]);
  const nav = [];
  if (page > 0) nav.push(btn('اللي قبل', `q:p:${page - 1}`));
  if ((page + 1) * PER_PAGE < SURAHS.length) nav.push(btn('اللي بعد', `q:p:${page + 1}`));
  if (nav.length) rows.push(nav);
  rows.push(backRow(back));
  return { inline_keyboard: rows };
}

export function menuText(page = 0) {
  const pages = Math.ceil(SURAHS.length / PER_PAGE);
  return card({
    title: 'القرآن الكريم',
    status: `صفحة ${ar(page + 1)} من ${ar(pages)} · 114 سورة`,
    body: ['📄 اضغط السورة تفتح صفحتها كصورة من المصحف', '🌅 آية اليوم · 🔎 أو دوّر بالكلمة'],
    foot: '604 صفحة مصحف المدينة — صورة وصوت',
  });
}

/** يبعت السورة: ملف لو حجمها تحت حد تيليجرام، ولينك لو أكبر. */
export async function sendSurah(env, chatId, number) {
  const surah = surahByNumber(number);
  if (!surah) return { ok: false, error: 'unknown_surah' };
  const url = AUDIO(surah.n);
  let size = null;
  try {
    const head = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(4000) });
    const len = head.headers.get('content-length');
    if (len) size = Number(len);
  } catch {
    size = null;
  }
  const title = `سورة ${surah.name} — ${surah.ayat} آية`;
  if (size && size > MAX_URL_BYTES) {
    return {
      ok: true,
      mode: 'link',
      message: `📖 <b>${title}</b>\nحجم السورة ${Math.round(size / 1048576)} ميجا، وتيليجرام بيسحب من اللينك لحد 20 ميجا بس — فده اللينك:\n${url}`,
    };
  }
  return { ok: true, mode: 'audio', audio: url, title };
}

/** نص السورة (مختصر لو طويلة) — بيستخدم كبديل لما الصوت ميرضاش يتبعت. */
export async function surahText(number, limit = 3400) {
  const res = await fetch(`${API}/surah/${number}/quran-simple`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res || !res.ok) return null;
  const body = await res.json().catch(() => null);
  const ayahs = body?.data?.ayahs;
  if (!Array.isArray(ayahs) || !ayahs.length) return null;
  let out = '';
  for (const a of ayahs) {
    const line = `${a.text} (${a.numberInSurah}) `;
    if (out.length + line.length > limit) {
      out += '\n…';
      break;
    }
    out += line;
  }
  return out.trim();
}

/** رقم الآية اليومي: ثابت في نفس اليوم ومتوزع على المصحف كله. */
export function ayahIndexForDate(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000);
  return (day % TOTAL_AYAT) + 1;
}

export function refForIndex(index) {
  let left = Math.max(1, Math.min(TOTAL_AYAT, index));
  for (const s of SURAHS) {
    if (left <= s.ayat) return { surah: s.n, ayah: left, name: s.name };
    left -= s.ayat;
  }
  return { surah: 1, ayah: 1, name: 'الفاتحة' };
}

export function todayRef(date = new Date()) {
  return refForIndex(ayahIndexForDate(date));
}

export async function fetchAyah(ref) {
  const res = await fetch(`${API}/ayah/${ref.surah}:${ref.ayah}/quran-simple`).catch(() => null);
  if (!res || !res.ok) return null;
  const body = await res.json().catch(() => null);
  return body?.data?.text || null;
}

export async function searchAyahs(keyword, limit = 5) {
  const res = await fetch(`${API}/search/${encodeURIComponent(keyword)}/all/quran-simple`).catch(() => null);
  if (!res || !res.ok) return null;
  const body = await res.json().catch(() => null);
  const matches = body?.data?.matches;
  if (!Array.isArray(matches)) return null;
  return matches.slice(0, limit).map((m) => ({
    text: m.text,
    surah: m.surah?.number || 0,
    surahName: m.surah?.name || '',
    ayah: m.numberInSurah || 0,
  }));
}

/** نص الصفحة من المصحف (بديل لما الصورة متوصلش). */
export async function pageText(page, limit = 3600) {
  const p = Math.max(1, Math.min(PAGE_COUNT, Number(page) || 1));
  const res = await fetch(`https://api.alquran.cloud/v1/page/${p}/quran-uthmani`, {
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res || !res.ok) return null;
  const body = await res.json().catch(() => null);
  const ayahs = body?.data?.ayahs;
  if (!Array.isArray(ayahs) || !ayahs.length) return null;
  let out = '';
  for (const a of ayahs) {
    const line = `${a.text} (${a.numberInSurah}) `;
    if (out.length + line.length > limit) {
      out += '…';
      break;
    }
    out += line;
  }
  return out.trim();
}

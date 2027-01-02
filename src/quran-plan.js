// اختيار سورة للقناة من غير تكرار.
// محمد، ٢ يناير: «خلّي اختيار السورة يتجنّب أي سورة اتنشرت قبل كده. نفس السورة
// مرتين على قناة قرآن عيب.» — ده مش اختياري.
//
// الطريقة: نصوص فواتح السور (أول ٢٤ حرف بعد الهمزات والتشكيل) في
// data/quran-openings.json، فنعرف من نص البوست نفسه أي سورة، من غير ما نعتمد
// على ذاكرة حد. والقرار من سجل الطابور الحقيقي، مش من لستة مكتوبة بإيد.

import openings from '../data/quran-openings.json' with { type: 'json' };

/** توحيد الحروف: نشيل التشكيل، ونتوحّد الهمزات والألف المقصورة والتاء المربوطة،
 * عشان نفس الآية المكتوبة بخط تاني (ألهاكم / ألهىكم) تتعرف. */
export function normArabic(s) {
  return String(s || '')
    .replace(/\ufeff/g, '')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[\u0671\u0623\u0625\u0622]/g, '\u0627')
    .replace(/[\u0649\u0626\u06CC]/g, '\u064A')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u06A9/g, '\u0643')
    .replace(/\s+/g, '')
    // كل اللي مش حرف عربي أو رقم بيتشال: أقواس التزويق، وسوم HTML، علامات.
    .replace(/[^\u0621-\u064A0-9]/g, '');
}

const OPENINGS = openings.map((s) => ({ n: s.n, name: s.name, open: s.open }));

/** أطول جزء مشترك بين نصين (حروف متتالية) — للمقارنة مع اختلاف الرسم. */
export function commonRun(a, b) {
  if (!a || !b) return 0;
  const m = b.length;
  let prev = new Array(m + 1).fill(0);
  let best = 0;
  for (let i = 1; i <= a.length; i += 1) {
    const cur = new Array(m + 1).fill(0);
    for (let j = 1; j <= m; j += 1) {
      if (a[i - 1] === b[j - 1]) {
        cur[j] = prev[j - 1] + 1;
        if (cur[j] > best) best = cur[j];
      }
    }
    prev = cur;
  }
  return best;
}

/** هيكل الحروف: بعد التوحيد، شيل حروف العلة (ا/ي/و) — الرسم بيفرق فيها كتير
 * (ألهاكم / ألهىكم) والمعنى نفسه. */
export function skeleton(s) {
  return normArabic(s).replace(/[\u0627\u064A\u0648]/g, '');
}

/** أي سورة في نص البوست؟ null لو مش معروف — «مش عارف» ≠ «جديدة».
 * نوعان من البوستات: نص السورة كامل (فيديو أو نص)، أو اسم السورة لوحده
 * (بوستات الفيديو القديمة اسمها في الـbody وبس). */
export function surahOf(body) {
  const t = normArabic(body);
  if (!t) return null;

  // اسم السورة لوحده: البوست قصير، فالمقارنة بالاسم مش بالنص.
  if (t.length <= 20) {
    for (const s of OPENINGS) {
      const name = normArabic(s.name);
      if (!name) continue;
      if (t === name || (name.length >= 4 && t.includes(name))) return s.n;
    }
  }

  // نص السورة: نشيل البسملة الأول — فاتحة الكتاب نفسها هي البسملة، فلو سيبناها
  // كل بوست بيبدأ بالبسملة كان بيتحسب «الفاتحة».
  const BASMALA = 'بسماللهالرحمنالرحيم';
  let body2 = t.startsWith(BASMALA) ? t.slice(BASMALA.length) : t;
  if (body2.length < 6) {
    // مفيش غير البسملة = الفاتحة.
    return t.startsWith(BASMALA) ? 1 : null;
  }
  for (const s of OPENINGS) {
    if (s.n === 1 || !s.open) continue;
    // الفواتح القصيرة («الم»، «حم»، «يس») بتظهر جوه كلام كتير — فاتحة السورة
    // لازم تكون في الأول. الطويلة تنفع في أي مكان.
    const hit = s.open.length >= 10 ? body2.includes(s.open) : body2.startsWith(s.open);
    if (hit) return s.n;
  }
  // نفس الآية بخط تاني: مطابقة على هيكل الحروف من غير حروف العلة.
  const k = body2.replace(/[\u0627\u064A\u0648]/g, '');
  if (k.length >= 6) {
    for (const s of OPENINGS) {
      if (s.n === 1) continue;
      const sk = skeleton(s.open);
      if (sk.length >= 6 && k.includes(sk)) return s.n;
    }
  }
  // آخر حل: أطول جزء مشترك، بحد ١٢ حرف (عالي عشان ما نغلطش في سورة تانية).
  let best = { n: null, run: 0 };
  for (const s of OPENINGS) {
    if (s.n === 1 || !s.open) continue;
    const run = commonRun(s.open, body2);
    if (run > best.run) best = { n: s.n, run };
  }
  return best.run >= 12 ? best.n : null;
}

export function surahName(n) {
  return OPENINGS.find((s) => s.n === Number(n))?.name || null;
}

// سور ممنوعة على القناة بقرار محمد: النصر مش تتنشر، والقدر اتنشرت وممنوع تتكرر.
export const BANNED_SURAHS = [110, 97];

/**
 * السور الجاية: بالترتيب من الأول، من غير أي سورة استُخدمت قبل كده.
 * used: أرقام سور اتنشرت أو اتجدولت. count: كام سورة محتاج.
 */
export function planSurahs(used = [], count = 1, { banned = BANNED_SURAHS, from = 1 } = {}) {
  const taken = new Set(used.map(Number));
  for (const b of banned) taken.add(Number(b));
  const out = [];
  for (let n = from; n <= 114 && out.length < count; n += 1) {
    if (!taken.has(n)) out.push(n);
  }
  return out;
}

/** من لستة بوستات [{id, body}] نطلع: السور المستخدمة، المكررة، والمش معروفة. */
export function auditPosts(posts = []) {
  const used = [];
  const unknown = [];
  for (const p of posts) {
    const n = surahOf(p.body);
    if (n === null) unknown.push(p.id ?? null);
    else used.push(n);
  }
  const seen = new Set();
  const dupes = [];
  for (const n of used) {
    if (seen.has(n)) dupes.push(n);
    seen.add(n);
  }
  return { used, dupes, unknown };
}

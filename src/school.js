// حسابات الطلبة: النسبة والمجموع، وعدّاد الامتحانات.
import { ar } from './voice.js';

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** بيحوّل الأرقام العربي لاتيني. */
export function toLatinNumbers(text) {
  return String(text || '').replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

const num = (s) => Number(toLatinNumbers(s).replace(/[,٬]/g, ''));

/** «نسبة 45 من 60» → ٧٥٪ · «مجموع 40 50 30» → المجموع والمتوسط. بيرجع نص أو null. */
export function gradeMath(raw) {
  const text = toLatinNumbers(raw).trim();

  const pct = text.match(/^(?:نسبه|نسبة|النسبه|النسبة)\s+([\d.]+)\s*(?:من|\/|على)\s*([\d.]+)$/);
  if (pct) {
    const got = num(pct[1]);
    const all = num(pct[2]);
    if (!all) return 'مينفعش أقسم على صفر 🙃';
    const value = (got / all) * 100;
    const rounded = Math.round(value * 10) / 10;
    return `📊 ${ar(got)} من ${ar(all)} = <b>${ar(rounded)}٪</b>`;
  }

  const sum = text.match(/^(?:مجموع|المجموع|درجاتي|درجاتى)\s+(.+)$/);
  if (sum) {
    const numbers = (sum[1].match(/\d+(?:\.\d+)?/g) || []).map(num);
    if (!numbers.length) return 'اكتب الدرجات ورا بعضها بالأرقام، مثلاً: مجموع ٤٠ ٥٠ ٣٠';
    const total = numbers.reduce((a, b) => a + b, 0);
    const avg = Math.round((total / numbers.length) * 10) / 10;
    return `🧮 المجموع: <b>${ar(total)}</b>\n`
      + `📈 المتوسط: <b>${ar(avg)}</b>\n`
      + `🔢 عدد الدرجات: ${ar(numbers.length)}`;
  }

  return null;
}

/** تاريخ القاهرة النهارده بصيغة YYYY-MM-DD. */
export function cairoToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/** «15/1» أو «15-1-2027» أو «2027-01-15» → YYYY-MM-DD (السنة الجاية لو التاريخ عدّى). */
export function parseExamDate(text, today = cairoToday()) {
  const clean = toLatinNumbers(text).trim().replace(/[.\\]/g, '/').replace(/-/g, '/');
  let day, month, year;
  let m = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (m) {
    [, year, month, day] = m;
  } else {
    m = clean.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (!m) return null;
    day = m[1];
    month = m[2];
    year = m[3];
    if (year && year.length === 2) year = `20${year}`;
  }
  const d = Number(day);
  const mo = Number(month);
  if (!d || !mo || d > 31 || mo > 12) return null;

  const iso = (y) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (year) return iso(year);
  const thisYear = iso(today.slice(0, 4));
  return thisYear >= today ? thisYear : iso(Number(today.slice(0, 4)) + 1);
}

/** عدد الأيام من النهارده لتاريخ (سالب لو عدّى). */
export function daysUntil(dateIso, today = cairoToday()) {
  const a = Date.parse(`${today}T00:00:00Z`);
  const b = Date.parse(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

/** «امتحان رياضة 15/1» → { name, date } أو null. */
export function parseExamCommand(text, today = cairoToday()) {
  const clean = String(text || '').trim();
  const m = clean.match(/^(?:امتحان|اختبار|امتحان جديد)\s+(.+)$/);
  if (!m) return null;
  const rest = m[1].trim();
  const dateMatch = rest.match(/(\d[\d./-]*)$/);
  if (!dateMatch) return { error: 'اكتب التاريخ كده: «امتحان رياضة 15/1» أو «امتحان فيزياء 20/1/2027».' };
  const date = parseExamDate(dateMatch[1], today);
  if (!date) return { error: 'التاريخ مش مفهوم. اكتبه كده: «امتحان رياضة 15/1».' };
  const name = rest.slice(0, dateMatch.index).trim().replace(/[|｜]+$/, '').trim();
  if (!name) return { error: 'اكتب اسم المادة، مثلاً: «امتحان رياضة 15/1».' };
  return { name: name.slice(0, 40), date };
}

/** «الامتحانات» / «باقي كام» → نص جاهز. */
export function examsText(exams = [], today = cairoToday(), scope = 'self') {
  const list = (Array.isArray(exams) ? exams : [])
    .filter((e) => e && e.date)
    .map((e) => ({ ...e, days: daysUntil(e.date, today) }))
    .filter((e) => e.days !== null)
    .sort((a, b) => a.days - b.days);

  const forGroup = scope === 'group';
  if (!list.length) {
    return forGroup
      ? 'مفيش امتحانات متسجلة للجروب. اكتب «امتحان رياضة 15/1» وأنا أعدّها.'
      : 'مفيش امتحانات متسجلة. اكتب «امتحان رياضة 15/1» وأنا أعدّها.';
  }

  const lines = list.map((e) => {
    if (e.days > 0) return `🔹 <b>${e.name}</b> — باقي ${ar(e.days)} يوم (${e.date})`;
    if (e.days === 0) return `🔸 <b>${e.name}</b> — النهارده! (${e.date})`;
    return `▪️ <b>${e.name}</b> — عدّى بـ ${ar(Math.abs(e.days))} يوم (${e.date})`;
  });
  // ليستة الجروب مشتركة بين كل الأعضاء، فبنسمّيها باسمها عشان محدش يفتكرها جدوله الشخصي.
  const header = forGroup ? '🗓 <b>امتحانات الجروب</b>' : '🗓 <b>امتحاناتنا</b>';
  return `${header}\n${lines.join('\n')}`;
}

// جدول الحصص الأسبوعي: «حصة الأحد رياضة 9» ثم «جدولي» بيعرض الأسبوع كله.
import { normalise } from './text.js';
import { toLatinNumbers } from './school.js';

export const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const DAY_ALIASES = {
  السبت: 'السبت', سبت: 'السبت',
  الأحد: 'الأحد', الاحد: 'الأحد', حد: 'الأحد',
  الاثنين: 'الاثنين', الاتنين: 'الاثنين', اثنين: 'الاثنين', اتنين: 'الاثنين',
  الثلاثاء: 'الثلاثاء', ثلاثاء: 'الثلاثاء', التلات: 'الثلاثاء', التلاتاء: 'الثلاثاء',
  الأربعاء: 'الأربعاء', الاربعاء: 'الأربعاء', اربع: 'الأربعاء',
  الخميس: 'الخميس', خميس: 'الخميس',
  الجمعة: 'الجمعة', جمعه: 'الجمعة', جمعة: 'الجمعة',
};
const MAX_CLASSES = 20;

/** يوم عربي من أي صيغة → اليوم القياسي، أو null. */
export function dayOf(word) {
  const key = normalise(word || '').replace(/^ال/, '');
  for (const [alias, day] of Object.entries(DAY_ALIASES)) {
    if (normalise(alias).replace(/^ال/, '') === key) return day;
  }
  return null;
}

/** «9» أو «9:30» أو «9:30 م» → { time: '09:30', label: '9:30 ص' } */
export function parseTime(hourText, minuteText = '', suffix = '') {
  const hour = Number(toLatinNumbers(hourText));
  const minute = minuteText ? Number(toLatinNumbers(minuteText)) : 0;
  if (!Number.isInteger(hour) || hour > 23) return null;
  if (!Number.isInteger(minute) || minute > 59) return null;
  const pm = /م|مساء|بعد الضهر/.test(suffix || '');
  const am = /ص|صباح|الصبح/.test(suffix || '');
  let h = hour;
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  if (h > 23) return null;
  const label = `${h % 12 === 0 ? 12 : h % 12}:${String(minute).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
  return { time: `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, label };
}

/** «حصة الأحد رياضة 9» → { day, subject, time, label } أو { error } أو null. */
export function parseClassCommand(text) {
  const clean = String(text || '').trim();
  const m = clean.match(/^(?:حصة|حصه|محاضرة|محاضره)\s+(.+)$/);
  if (!m) return null;
  const rest = m[1].trim();
  const firstWord = rest.split(/\s+/)[0];
  const day = dayOf(firstWord);
  if (!day) return { error: `اكتب اليوم من دول: ${DAYS.join(' · ')}. مثال: «حصة الأحد رياضة 9».` };
  const afterDay = rest.slice(firstWord.length).trim();
  const timeMatch = afterDay.match(/(\d{1,2})(?::(\d{1,2}))?\s*(ص|م|صباح|مساء|الصبح|بعد الضهر)?\s*$/);
  if (!timeMatch) return { error: 'اكتب الساعة في الآخر، مثال: «حصة الأحد رياضة 9» أو «حصة الأحد رياضة 9:30 م».' };
  const subject = afterDay.slice(0, timeMatch.index).trim();
  if (!subject) return { error: 'اكتب اسم المادة، مثال: «حصة الأحد رياضة 9».' };
  const time = parseTime(timeMatch[1], timeMatch[2], timeMatch[3]);
  if (!time) return { error: 'الساعة مش مفهومة. مثال: «حصة الأحد رياضة 9» أو «حصة الأحد رياضة 9:30 م».' };
  return { day, subject: subject.slice(0, 30), ...time };
}

/** بيضيف/بيحدّث حصة في الجدول. بيرجع الجدول الجديد. */
export function upsertClass(classes, entry) {
  const list = (Array.isArray(classes) ? classes : []).filter((c) => !(c.day === entry.day && c.subject === entry.subject));
  list.push({ day: entry.day, subject: entry.subject, time: entry.time, label: entry.label });
  return list
    .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.time.localeCompare(b.time))
    .slice(0, MAX_CLASSES);
}

/** نص الجدول، مع تعليم يوم النهارده. */
export function scheduleText(classes, today = null) {
  const list = Array.isArray(classes) ? classes : [];
  if (!list.length) return 'الجدول فاضي. اكتب «حصة الأحد رياضة 9» وأنا أرتّبه.';
  const lines = [];
  for (const day of DAYS) {
    const dayClasses = list.filter((c) => c.day === day).sort((a, b) => a.time.localeCompare(b.time));
    if (!dayClasses.length) continue;
    const mark = today === day ? ' 🔹' : '';
    lines.push(`<b>${day}${mark}</b>`);
    for (const c of dayClasses) lines.push(`  • ${c.subject} — ${c.label}`);
  }
  return `🗓 <b>جدول الأسبوع</b>\n${lines.join('\n')}`;
}

/** يوم النهارده بالعربي (بتوقيت القاهرة) — السبت أول الأسبوع. */
export function todayArabic(now = new Date()) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'long' }).format(now);
  const map = { Saturday: 'السبت', Sunday: 'الأحد', Monday: 'الاثنين', Tuesday: 'الثلاثاء', Wednesday: 'الأربعاء', Thursday: 'الخميس', Friday: 'الجمعة' };
  return map[name] || null;
}

/** «امسح حصة الأحد رياضة» → { day, subject } أو null. */
export function parseRemoveClass(text) {
  const m = String(text || '').trim().match(/^(?:امسح|احذف|شيل)\s+(?:حصة|حصه)\s+(.+)$/);
  if (!m) return null;
  const rest = m[1].trim();
  const firstWord = rest.split(/\s+/)[0];
  const day = dayOf(firstWord);
  const subject = rest.slice(firstWord.length).trim();
  if (!day || !subject) return { error: 'اكتبها كده: «امسح حصة الأحد رياضة».' };
  return { day, subject: subject.slice(0, 30) };
}

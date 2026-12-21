// فهم أوامر الإدارة بالمعنى مش بالكلمة الحرفية: مترادفات + جذور + كلمات متقاربة.
import { normalise } from './text.js';

const has = (t, ...words) => words.some((w) => t.includes(w));

/**
 * بيحوّل نص حر لأمر إداري: pin · unpin · mute · unmute · kick · promote · demote · lock · unlock.
 * بيرجع null لو مفيش أمر.
 */
export function matchAdminCommand(raw) {
  const t = normalise(String(raw || ''))
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;

  // الكلمات اللاتينية الصريحة الأول
  if (has(t, 'unmute')) return 'unmute';
  if (has(t, 'unban')) return 'unban';
  if (has(t, 'unpin')) return 'unpin';
  if (has(t, 'promote')) return 'promote';
  if (has(t, 'demote')) return 'demote';

  // إلغاء الكتم لازم يتشاف قبل الكتم
  if (has(t, 'كتم') && has(t, 'الغاء', 'فك', 'شيل', 'رفع', 'الغي')) return 'unmute';

  const adminWord = has(t, 'ادمن', 'مشرف', 'admin', 'مشريف', 'اداره', 'مدير');
  const downWord = has(t, 'نزل', 'تنزيل', 'شيل', 'الغي', 'الغاء', 'الغاء', 'اعزل', 'فك', 'demote', 'ازل');
  const upWord = has(t, 'رفع', 'ارفع', 'خلي', 'خليه', 'اعمل', 'اعمله', 'ادمنه', 'promote', 'بقى', 'ترقيه', 'ترقية', 'رقيه');

  if (adminWord) {
    if (downWord) return 'demote';
    return 'promote';
  }

  if (has(t, 'تثبيت', 'ثبت', 'اثبت', 'ثبته', 'ثبتها', 'pin', 'مثبت')) {
    if (has(t, 'شيل', 'الغاء', 'فك', 'الغي', 'unpin')) return 'unpin';
    return 'pin';
  }

  if (has(t, 'كتم', 'اسكت', 'سكت', 'خرس', 'mute', 'منع الكلام', 'منع كلام', 'مكتوم')) return 'mute';
  // «عزل» = تقييد العضو (نفس أثر الكتم عند تيليجرام)
  if (has(t, 'عزل', 'اعزل', 'عزله')) return 'mute';

  // فك الحظر قبل الحظر
  if (has(t, 'حظر', 'ban') && has(t, 'الغاء', 'فك', 'شيل', 'رفع', 'الغي', 'unban')) return 'unban';
  if (has(t, 'حظر', 'احظر', 'ban')) return 'ban';
  if (has(t, 'طرد', 'اطرد', 'اخرج', 'اطلع', 'بره الجروب', 'شيله من')) return 'kick';

  if (has(t, 'قفل', 'اقفل', 'close')) return 'lock';
  if (has(t, 'فتح', 'افتح', 'open')) return 'unlock';

  // «اعمله ادمن» بتيجي هنا لو الكلمة متقسمة غلط
  if (upWord && has(t, 'مشرف', 'ادمن')) return 'promote';
  return null;
}

// كلمات مزدوجة المعنى: لوحدها مش أمر — بنسأل قبل أي تنفيذ.
const AMBIGUOUS = {
  'رفع': ['رفع ادمن', 'شيل القيد'],
  'ارفع': ['رفع ادمن', 'شيل القيد'],
  'شيل': ['شيل التثبيت', 'فك الكتم', 'الغاء الحظر', 'تنزيل من المشرفية'],
  'فك': ['فك الكتم', 'الغاء الحظر', 'شيل التثبيت'],
  'الغي': ['الغاء الحظر', 'فك الكتم', 'تنزيل من المشرفية'],
  'نزل': ['تنزيل من المشرفية'],
};
const FILLER = ['يا', 'بوت', 'لو', 'سمحت', 'من', 'فضلك', 'بس'];

/** بيرجع { word, options } لو الرسالة كلمة مزدوجة المعنى لوحدها، وإلا null. */
export function ambiguousAdminWord(raw) {
  const t = normalise(String(raw || ''))
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  const words = t.split(' ');
  if (words.length > 2) return null;
  const hit = words.find((w) => AMBIGUOUS[w]);
  if (!hit) return null;
  if (words.some((w) => !AMBIGUOUS[w] && !FILLER.includes(w))) return null;
  return { word: hit, options: AMBIGUOUS[hit] };
}

/** وصف الهدف: اسم + يوزرنيم + آيدي — بيتكتب في كل رد إداري. */
export function describeTarget(user, { photo = true } = {}) {
  const name = String(user?.first_name || user?.username || 'عضو').trim();
  const user2 = user?.username ? '@' + user.username : 'من غير يوزر';
  const id = user?.id ? String(user.id) : '؟';
  return { name, username: user2, id, photo };
}

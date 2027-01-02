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


// ---------------- المطابقة الصارمة ----------------
// قاعدة 2026-12-28 (قرار محمد): الأمر صيغة كاملة، مش كلمة جوّه رسالة.
// أول كلمة في الرسالة لازم تكون فعل أمر (أو /قبلها)، والباقي إما فاضي أو هدف
// (@يوزر أو آيدي). أي كلام زيادة = مش أمر، ومفيش تنفيذ.
// 2027-01-02 · محمد في «Out of Office»: «طرده» و«امسح» مبيعملوش حاجة و«طرد» و«مسح»
// بيعملوا — لأن المطابقة كانت على الكلمة الحرفية بس. في جروب بيتكلم مصري ده كان
// العيب كله. كل فعل إداري بقى مسجّل بأشكاله اللي الناس بتكتبها: بألف الوصل،
// بالضمير المتصل (ـه/ـها/ـهم)، وبالجمع (ـو/ـوه).
const ACTION_WORDS = {
  mute: ['كتم', 'اكتم', 'كتمه', 'اكتمه', 'كتموه', 'اكتموه', 'كتموها', 'اسكت', 'اخرس'],
  unmute: ['فك الكتم', 'الغاء الكتم', 'شيل الكتم', 'فك كتم', 'الغاء كتم', 'شيل كتم'],
  kick: ['طرد', 'اطرد', 'طرده', 'اطرده', 'طردوه', 'اطردوه', 'طردوها', 'اطردوها'],
  ban: ['حظر', 'احظر', 'حظره', 'احظره', 'حظروه', 'احظروه', 'ban'],
  unban: ['فك الحظر', 'الغاء الحظر', 'شيل الحظر', 'الغاء حظر', 'فك حظر', 'unban'],
  promote: ['رفع', 'ارفع', 'ارفعه', 'رفعوه', 'ترقيه', 'ترقية', 'رقّي', 'promote'],
  // كلمات الهدف المسموحة بعد أمر الترقية/التنزيل (مش كلام زيادة)
  demote: ['نزل', 'انزل', 'نزله', 'نزلوه', 'تنزيل', 'شيل الادمن', 'شيل مشرف', 'demote'],
  pin: ['ثبت', 'تثبيت', 'ثبته', 'ثبتوه', 'pin'],
  unpin: ['شيل التثبيت', 'الغاء التثبيت', 'unpin'],
  warn: ['انذار', 'إنذار', 'انذره', 'انذروه', 'حذره', 'تحذير'],
  lock: ['قفل', 'اقفل'],
  unlock: ['فتح', 'افتح'],
};

// كلمات ممنوعة تمامًا كأوامر: تصريفات وكلام عادي في المصري.
export const FORBIDDEN = ['قفلت', 'فتحت', 'قفلها', 'فتحها', 'كتمته', 'كتمتها', 'طردته', 'حظرته', 'مسحت',
  // 2026-12-28 · كلام مصري عادي: «اطلع من التعليم» هزار، مش أمر طرد.
  'اطلع', 'اخرج', 'امشي', 'انزل', 'اطلعوا', 'امشوا', 'اخرجوا', 'انزلوا'];

const TARGET_ONLY = /^@[A-Za-z0-9_]{1,32}$|^[A-Za-z0-9_]{2,32}$|^\d{4,}$/;

// ٢٠٢٦-١٢-٢٨ · كلمات وصف مسموحة بعد أي أمر إداري: «كتم مشرف @يوزر» = كتم @يوزر.
// قاعدة main: أمر معروف + هدف + كلمة وصف = ينفّذ. أي كلام تاني = رسالة توضيح.
export const DESCRIPTOR_WORDS = ['مشرف', 'ادمن', 'عضو', 'مستخدم', 'رساله', 'رسايل', 'مخالف', 'العضو', 'المستخدم', 'المشرف'];

/** الأمر الصارم: بيرجع {action, target} أو null. */
export function strictAdminCommand(text, { allowObject = false, allowReason = false } = {}) {
  const t = normalise(String(text || ''))
    .replace(/[^\p{L}\p{N}@_ ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  const words = t.split(' ');
  if (FORBIDDEN.includes(words[0])) return null;
  // أطول تطابق أولًا (فك الكتم قبل كتم)
  let best = null;
  for (const [action, forms] of Object.entries(ACTION_WORDS)) {
    for (const form of forms) {
      const f = form.split(' ');
      if (f.every((w, i) => words[i] === w) && (!best || f.length > best.len)) best = { action, len: f.length };
    }
  }
  if (!best) return null;
  const rest = words.slice(best.len);
  if (!rest.length) return { action: best.action, target: null };
  // «قفل الدردشة» / «فتح الجروب» / «رفع مشرف» صيغة كاملة معروفة
  const obj = rest.join(' ');
  const OBJECTS = {
    lock: ['الدردشه', 'الجروب', 'الشات', 'الكلام'],
    unlock: ['الدردشه', 'الجروب', 'الشات', 'الكلام'],
    promote: ['مشرف', 'ادمن', 'رتبه'],
    demote: ['مشرف', 'ادمن', 'رتبه'],
  };
  if (OBJECTS[best.action] && OBJECTS[best.action].includes(obj)) return { action: best.action, target: null };
  if (best.action === 'lock' || best.action === 'unlock') return null;
  // ٢٠٢٦-١٢-٢٨ · «رفع مشرف @يوزر» و«تنزيل مشرف 123»: كلمة الهدف المسموحة تتشال
  // وبعدها الهدف. قبل كده كان بيرجع null فالأمر ماكانش بيوصل للمسار خالص.
  // 2026-12-31 · قرار محمد: الأمر صيغة كاملة — الأمر نفسه + هدف واحد بس (@يوزر أو آيدي).
  // أي كلمة زيادة (وصف، سبب، أو كلام عادي) = مش أمر، ومفيش تنفيذ. ده اللي بيمنع
  // «كتم» أو «طرد» وسط جملة عادية إنها تمسك حد.
  void allowReason;
  let parts = rest;
  if ((OBJECTS[best.action] && OBJECTS[best.action].includes(rest[0]))) {
    parts = rest.slice(1);
    if (!parts.length) return { action: best.action, target: null };
  }
  // allowObject: الرسالة فيها منشن داخلي (text_mention) فالكلمة الزيادة هي اسم العضو.
  if (parts.length === 1 && (TARGET_ONLY.test(parts[0]) || allowObject)) return { action: best.action, target: parts[0] };
  return null;
}


// نداء البوت في أول الرسالة: «يا بوت اقفل الدردشة» لازم يبقى أمر بعد شيل النداء.
const WAKE_WORDS = ['يا بوت', 'يا سايبورغ', 'يا سايبروج', 'يا حامي', 'بوت', 'سايبورغ', 'سايبروج', 'bot', 'cyborg'];

/** بيشيل النداء والمنشن والعلامات من أول الرسالة، وبيرجّع اللي فاضل. */
export function stripWake(text) {
  let t = String(text || '').trim();
  for (let i = 0; i < 3; i += 1) {
    const before = t;
    // المنشن الأول (لو شيلنا @ كعلامة ترقيم قبلها، المنشن بيضيع)
    t = t.replace(/^@[A-Za-z0-9_]{3,32}[\s,،]*/u, '').trim();
    t = t.replace(/^[\s\p{Extended_Pictographic}\p{P}]+/gu, '').trim();
    for (const w of WAKE_WORDS) {
      const re = new RegExp(`^${w}(?=\\s|$)`, 'iu');
      if (re.test(t)) {
        t = t.replace(re, '').trim();
        break;
      }
    }
    if (t === before) break;
  }
  return t;
}

/** هل الرسالة مجرد نداء للبوت («بوت» لوحدها)؟ */
export function isWakeOnly(text) {
  const raw = String(text || '').trim();
  if (!raw) return false;
  // 2026-12-29 · إيموجي لوحدها (أو علامات) مش نداء للبوت — كانت بتخلي البوت يرد على 😂 في الجروب.
  if (!/[\u0621-\u064Aa-zA-Z]/.test(raw)) return false;
  return stripWake(raw) === '';
}

/** الأمر لو الرسالة بتبدأ بفعل أمر إداري، حتى لو الباقي مش مفهوم — للتوضيح مش للتنفيذ. */
export function adminVerbOf(text) {
  const t = normalise(String(text || ''))
    .replace(/[^\p{L}\p{N}@_ ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  const words = t.split(' ');
  if (FORBIDDEN.includes(words[0])) return null;
  let best = null;
  for (const [action, forms] of Object.entries(ACTION_WORDS)) {
    for (const form of forms) {
      const f = form.split(' ');
      if (f.every((w, i) => words[i] === w) && (!best || f.length > best.len)) best = { action, len: f.length };
    }
  }
  return best ? best.action : null;
}

/** صيغة الأمر الصح لكل فعل — بتتقال لما الأمر يبقى مش مفهوم. */
export const USAGE = {
  mute: 'كتم @اليوزر أو كتم 123456',
  unmute: 'الغاء كتم @اليوزر',
  kick: 'طرد @اليوزر',
  ban: 'حظر @اليوزر',
  unban: 'الغاء حظر @اليوزر',
  promote: 'رفع مشرف @اليوزر',
  demote: 'تنزيل مشرف @اليوزر',
  pin: 'ثبت (بالرد على الرسالة)',
  unpin: 'شيل التثبيت (بالرد على الرسالة)',
  warn: 'انذار @اليوزر',
  lock: 'قفل الدردشة',
  unlock: 'فتح الدردشة',
};

/**
 * 2027-01-02 · «أقرب أمر»: لما المشرف يكتب حاجة شكلها أمر ومطابقتش أي أمر مسجّل،
 * بنقول له أقرب أمر بدل السكوت. الأعضاء مش بيشوفوا السطر ده (الجروب بيفضل هادي).
 */
export function closestCommandWord(text) {
  const t = normalise(String(text || ''))
    .replace(/[^\p{L}\p{N}@_ ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  const words = t.split(' ');
  if (words.length > 2) return null;
  const first = words[0];
  if (first.length < 4) return null;
  let best = null;
  for (const [action, forms] of Object.entries(ACTION_WORDS)) {
    for (const form of forms) {
      const f = normalise(form.split(' ')[0]);
      if (f.length < 3) continue;
      if (Math.abs(f.length - first.length) > 2) continue;
      const d = editDistance(first, f);
      if (d <= 1 && (!best || d < best.d)) best = { d, action, word: form };
    }
  }
  return best ? { action: best.action, word: best.word } : null;
}

function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

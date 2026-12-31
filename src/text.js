// Arabic-aware text helpers: normalising, and deciding what a message contains.

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640/g;
const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/** Normalise Arabic so decorated or padded text still matches. */
export function normalise(input) {
  if (!input) return '';
  return String(input)
    .replace(ZERO_WIDTH, '')
    .replace(TASHKEEL, '')
    .replace(TATWEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** مفتاح مطابقة لأزرار القايمة: يشيل الإيموجي والرموز ويسيب الحروف بس. */
export function menuKey(input) {
  return normalise(input)
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Collapse a name for impersonation comparison: letters and digits only. */
export function fingerprint(input) {
  return normalise(input).replace(/[^\p{L}\p{N}]/gu, '');
}

const LINK_PATTERNS = [
  /https?:\/\//i,
  /\bwww\./i,
  /\bt\.me\//i,
  /\btelegram\.me\//i,
  /\b[a-z0-9-]+\.(com|net|org|info|me|ly|io|co|app|dev|xyz|top|site|online|store|shop|club|link|tv|cc|ru|de|uk|eg|sa|ae|qa|kw)\b/i,
];

export function hasLink(text, entities = []) {
  if (!text) return false;
  if (entities.some((e) => e.type === 'text_link' || e.type === 'url')) return true;
  return LINK_PATTERNS.some((re) => re.test(text));
}

export function hasMention(text, entities = []) {
  if (!text) return false;
  if (entities.some((e) => e.type === 'mention' || e.type === 'text_mention')) return true;
  return /(^|\s)@[a-z0-9_]{3,}/i.test(text);
}

export function isForwarded(message) {
  return Boolean(
    message.forward_origin ||
      message.forward_from ||
      message.forward_from_chat ||
      message.forward_date ||
      message.forward_sender_name,
  );
}

export function mediaKind(message) {
  if (message.photo) return 'photo';
  if (message.video) return 'video';
  if (message.video_note) return 'video_note';
  if (message.animation) return 'animation';
  if (message.sticker) return 'sticker';
  if (message.document) return 'document';
  if (message.audio || message.voice) return 'audio';
  return null;
}

export function messageText(message) {
  return message.text || message.caption || '';
}

/** A short key used for flood detection: same text, same user, same chat. */
export function floodKey(message) {
  const text = normalise(messageText(message)).slice(0, 120);
  const kind = mediaKind(message) || 'text';
  return `${message.chat.id}:${message.from?.id}:${kind}:${text}`;
}

// شتيمة صريحة بس — الكلام العادي زي «غبي/حمار» مش هنا عشان منمنعش هزار عادي.
const DEFAULT_BAD_WORDS = [
  'كس', 'كسم', 'كسمك', 'كس ام', 'شرموط', 'شرموطه', 'قحبه', 'قحب', 'عاهر', 'عاهره',
  'خول', 'خولات', 'عرص', 'معرص', 'ديوث', 'زاني', 'زانيه', 'لبوه', 'بتتناك', 'ناك',
  'متناك', 'طيز', 'طيزك', 'خرا', 'خراي', 'خره', 'بول', 'زق', 'زبي', 'احبش',
  'يلعن', 'ملعون', 'ابن الكلب', 'ابن الحرام', 'كلب', 'حقير', 'تافه', 'وسخ',
];

export function badWords(settings) {
  return (settings?.locks?.words_list || DEFAULT_BAD_WORDS).map(normalise).filter(Boolean);
}

export function containsBadWord(text, settings, wholeWordOnly = false) {
  const clean = normalise(text);
  if (!clean) return null;
  for (const word of badWords(settings)) {
    if (!word) continue;
    if (wholeWordOnly) {
      const re = new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, 'u');
      if (re.test(clean)) return word;
    } else if (clean.includes(word)) {
      return word;
    }
  }
  return null;
}

/** عدّ عربي مظبوط: ١ مفرد، ٢ مثنى، ٣–١٠ جمع، ١١+ مفرد. */
export function countWith(n, forms) {
  const value = Math.abs(Number(n) || 0);
  if (value === 1) return forms.one;
  if (value === 2) return forms.two;
  return `${value} ${value >= 3 && value <= 10 ? forms.few : forms.many}`;
}

export const memberCount = (n) => countWith(n, { one: 'عضو واحد', two: 'عضوين', few: 'أعضاء', many: 'عضو' });
export const messageCount = (n) => countWith(n, { one: 'رسالة واحدة', two: 'رسالتين', few: 'رسائل', many: 'رسالة' });

export function displayName(user) {
  if (!user) return 'حد';
  return [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || 'حد';
}

export function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * سطر المراجع بتاع الموديل ([[REF: …]]) مالوش لازمة عند المستخدم.
 * لو الموديل كتبه في نص الرد أو نسيه في مكان، بيتشال قبل الإرسال — مش بعدين.
 */
export function stripRefs(text) {
  const s = String(text || '');
  if (!/\[\[REF:/i.test(s)) return s;
  return s
    .replace(/\[\[REF:[\s\S]*?\]\]/gi, '')
    // 2026-12-31 · الرد بيتقطع على سقف التوكنات قبل ما يقفل ]] فالسطر كان بيطلع للعضو.
    .replace(/\[\[REF:[\s\S]*$/i, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** منشن حقيقي: بيفتح بروفايل العضو ويوصله إشعار — للأسامي اللي مش عندها يوزرنيم. */
export function mention(id, name) {
  const uid = Number(id);
  const label = escapeHtml(name) || 'عضو';
  if (!Number.isFinite(uid) || uid <= 0) return label;
  return `<a href="tg://user?id=${uid}">${label}</a>`;
}

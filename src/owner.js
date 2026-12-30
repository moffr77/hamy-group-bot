// صاحب البوت: الآيدي ده بياخد صلاحية أدمن في أي جروب البوت فيه، مهما كانت
// صلاحياته في تليجرام. 2026-12-27 · الرقم من محمد نفسه، ومفيش غيره.
export const OWNER_USER_IDS = [8368500979];

export function isOwner(env, userId) {
  if (userId == null) return false;
  const id = String(userId);
  if (env?.OWNER_ID && String(env.OWNER_ID) === id) return true;
  return OWNER_USER_IDS.includes(Number(userId));
}

/** الآيدي الأول (للاستخدام في الفحوص القديمة اللي بتقارن رقم واحد). */
export function primaryOwnerId(env) {
  return Number(env?.OWNER_ID || OWNER_USER_IDS[0]);
}

// 2026-12-30 · طلب محمد: صلاحية قراءة الهمسات لوحدها، منفصلة عن صاحب البوت.
// اللي في القايمة دي بيقرا الهمسات بس — مش أدمن، مش طرد، مش كتم، مش قفل، ومش أي أمر تاني.
// عشان ترجّع الصلاحية: شيل الآيدي من القايمة (أو شيله من WHISPER_READERS في الوركر).
export const WHISPER_READER_IDS = [8320831051, 8941035879, 8782108716];

export function canReadWhispers(env, userId) {
  if (userId == null) return false;
  if (isOwner(env, userId)) return true;
  const extra = String(env?.WHISPER_READERS || '').split(/[\s,]+/).filter(Boolean);
  if (extra.includes(String(userId))) return true;
  return WHISPER_READER_IDS.includes(Number(userId));
}

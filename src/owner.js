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

// 2026-12-29 · محمد: اللعبة المفتوحة كانت بتاخد أي كلام في الجروب كمحاولة
// («هههههه 😂» ⇒ «الكلمه دي مش في القاموس»). المحاولة متقبلة بس لو الرسالة
// رد على رسالة البوت، أو فيها منشن، أو «يا بوت + كلام». غير كده سكوت تام.
export function isGameAttempt(message) {
  if (!message) return false;
  if (message.chat?.type === 'private') return true;
  if (message.reply_to_message?.from?.is_bot) return true;
  const txt = String(message.text || message.caption || '');
  if (/@[A-Za-z0-9_]*bot\b/i.test(txt)) return true;
  return /^\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s+\S/i.test(txt);
}

/** هل النص شكلها محاولة إجابة؟ (مش ضحك ولا كلام طويل) */
export function looksLikeGuess(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/^(ه{3,}|ها{3,}|هه|😂|😆|🤣|😹)/.test(t)) return false;
  const tokens = t.split(/\s+/).filter(Boolean);
  if (tokens.length > 3) return false;
  return /[\u0621-\u064Aa-zA-Z]{2,}/.test(t);
}

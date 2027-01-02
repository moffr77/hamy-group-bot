// 2027-01-02 · قرار «نسيب الرسالة تعدي ولا لأ» في الجروب.
// كان شرط الإجابة بيقبل ٣ كلمات أو أقل بس، فأي إجابة أطول في لعبة مفتوحة كانت
// بتضيع في السكات: مفيش هاندلر بيشوفها. والقرار ده بقى دالة لوحدها عشان يتختبر
// من غير ما نفتح جروب حقيقي.

/** إجابة محتملة: قصيرة، فيها حروف، ومش ضحك. */
export function looksLikeGuess(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/^(ه{3,}|ها{3,}|هه|😂|😆|🤣|😹)/.test(t)) return false;
  const tokens = t.split(/\s+/).filter(Boolean);
  if (tokens.length > 3) return false;
  return /[\u0621-\u064Aa-zA-Z]{2,}/.test(t);
}

/** الرسالة دي تستاهل تدخل المسار الكامل (ألعاب/أوامر) ولا نتجاهلها؟ */
export function groupMessageMatters({ said = '', addressed = false, asks = false, isKnownCommand = false, gameOpen = false, guess = false } = {}) {
  if (addressed || asks || isKnownCommand) return true;
  if (guess) return true;
  // لعبة مفتوحة = أي رسالة ممكن تكون إجابة، مهما كان طولها.
  return Boolean(gameOpen);
}

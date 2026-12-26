// تحويل الأرقام العربي لاتيني — بيستخدمه الحاسبة والألعاب.
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** بيحوّل الأرقام العربي لاتيني. */
export function toLatinNumbers(text) {
  return String(text || '').replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

// تجهيز النص للقراءة الصوتية: نشيل كلام الأوامر والرموز، ونحوّل الأرقام لكلام مصري مقروء.

const ONES = ['صفر', 'واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة'];
const TEENS = ['عشرة', 'حداشر', 'اتناشر', 'تلاتاشر', 'أربعتاشر', 'خمستاشر', 'ستاشر', 'سبعتاشر', 'تمنتاشر', 'تسعتاشر'];
const TENS = ['', 'عشرة', 'عشرين', 'تلاتين', 'أربعين', 'خمسين', 'ستين', 'سبعين', 'تمنين', 'تسعين'];
const HUNDREDS = ['', 'مية', 'ميتين', 'تلتمية', 'ربعمية', 'خمسمية', 'ستمية', 'سبعمية', 'تمنمية', 'تسعمية'];

/** رقم من 0 لـ999 بكلام مصري. */
export function hundredsToWords(n) {
  if (n === 0) return '';
  const parts = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(HUNDREDS[h]);
  if (rest) {
    if (rest < 10) parts.push(ONES[rest]);
    else if (rest < 20) parts.push(TEENS[rest - 10]);
    else {
      const t = Math.floor(rest / 10);
      const o = rest % 10;
      parts.push(o ? `${ONES[o]} و${TENS[t]}` : TENS[t]);
    }
  }
  return parts.join(' و');
}

/** رقم كبير بكلام مصري: 2026 → «ألفين وستة وعشرين». */
export function numberToWords(value) {
  const n = Math.floor(Math.abs(Number(value)));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'صفر';
  if (n < 1000) return hundredsToWords(n);
  const millions = Math.floor(n / 1e6);
  const thousands = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  const parts = [];
  if (millions) {
    if (millions === 1) parts.push('مليون');
    else if (millions === 2) parts.push('مليونين');
    else parts.push(`${hundredsToWords(millions)} مليون`);
  }
  if (thousands) {
    if (thousands === 1) parts.push('ألف');
    else if (thousands === 2) parts.push('ألفين');
    else parts.push(`${hundredsToWords(thousands)} آلاف`);
  }
  if (rest) parts.push(hundredsToWords(rest));
  return parts.join(' و');
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/** ٢١/١٢/٢٠٢٦ أو 21-12-2026 → «واحد وعشرين ديسمبر، ألفين وستة وعشرين». */
function spokenDate(text) {
  return text.replace(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})/g, (m, d, mo, y) => {
    const day = Number(d);
    const month = Number(mo);
    if (month < 1 || month > 12 || day < 1 || day > 31) return m;
    const year = Number(y) < 100 ? 2000 + Number(y) : Number(y);
    return `${numberToWords(day)} ${MONTHS[month - 1]}، ${numberToWords(year)}`;
  });
}

/** 2026 → «ألفين وستة وعشرين» · 3.5 → «تلاتة وخمسة» (كسور بسيطة) · 50% → «خمسين في المية». */
function spokenNumbers(text) {
  return text
    .replace(/(\d+)\s*%/g, (m, n) => `${numberToWords(n)} في المية`)
    .replace(/(\d+)\s*:\s*(\d+)/g, (m, a, b) => `${numberToWords(a)} و${numberToWords(b)}`)
    .replace(/\d+(?:[.,]\d+)?/g, (m) => {
      const clean = m.replace(',', '.');
      if (clean.includes('.')) {
        const [whole, frac] = clean.split('.');
        return `${numberToWords(whole)} فاصلة ${numberToWords(frac)}`;
      }
      return numberToWords(clean);
    });
}

const COMMAND_WORDS = [
  'اقرا لي', 'اقرأ لي', 'اقرالي', 'اقرألي', 'اقرا', 'اقرأ', 'سمعني', 'سمعنيها', 'قول بصوت',
  'بصوت مصري', 'بصوت مصريه', 'بصوت بنت', 'بصوت ولد', 'بصوت راجل', 'بصوت ست', 'بصوت',
  'النص ده', 'النص دا', 'الكلام ده', 'الكلام دا', 'الجملة دي', 'الجملة دي', 'ده', 'دا', 'دي',
  'من فضلك', 'لو سمحت', 'بليز',
];

/** النص اللي المفروض يتقري بس — من غير أوامر ولا رموز. */
export function speakableText(raw) {
  let text = String(raw || '');
  // الأرقام العربية للاتينية بدري عشان التواريخ تتقري صح
  text = text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  text = spokenDate(text);
  // إنجليزي ولاتيني: بنسيب الحروف العربية والأرقام بس
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ');
  text = text.replace(/[«»"'`*_~<>\[\]{}()|\\/\\^#@$]/g, ' ');
  text = text.replace(/[!؟?.,،؛;:…\-–—]+/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  // شيل أوامر من الأول
  let changed = true;
  while (changed) {
    changed = false;
    for (const word of COMMAND_WORDS) {
      const w = word.replace(/\s+/g, '\\s+');
      const re = new RegExp(`^(?:${w})\\s+`, 'u');
      if (re.test(text)) {
        text = text.replace(re, '').trim();
        changed = true;
      }
    }
  }
  text = spokenNumbers(text);
  return text.replace(/\s+/g, ' ').trim();
}

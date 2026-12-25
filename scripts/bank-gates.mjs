// بوابات جودة على بنك الأسئلة كله — نفس نوع البوابات اللي بوت المناهج بيقيس بيها المحتوى،
// بس هنا على اللي البوت بيبعته فعلًا. أي سؤال بيخالف بوابة، السكربت بيرجّع فشل
// (والـCI والنشر بيقفوا عليه) وبيطبع أول أمثلة عشان الإصلاح يبقى واضح.
import { BANK } from '../src/bank.js';

const ARABIC = /[\u0621-\u064A]/g;
// تعبير رياضي برمز بين رقمين: ده اللي بيتقلب في العربي RTL لو اتبعت زي ما هو
const UNSAFE_MATH = /[0-9\u0660-\u0669]\s*[+×÷−%=]\s*[0-9\u0660-\u0669]/;
// أي علامة عزل أو محارف تحكم اتلزقت في البنك بالغلط (العزل بيحصل وقت العرض)
const CONTROL = /[\u2066-\u2069\u200e\u200f\u0000-\u0008\u000b-\u001f]/;
const MARKUP = /<[^>]+>|\*\*|__|\[[^\]]*\]\(/;

const gates = [
  {
    name: 'bidi: مفيش رمز رياضي بين رقمين',
    check: (q) => !UNSAFE_MATH.test(q.q),
    hint: 'اكتب العملية بالكلمة (زائد / في / ناقص / على)',
  },
  {
    name: 'نص السؤال سؤال فعلي',
    check: (q) => /[؟?]\s*$/.test(q.q.trim()),
    hint: 'السؤال لازم ينتهي بعلامة استفهام',
  },
  {
    name: 'طول السؤال معقول',
    check: (q) => q.q.trim().length >= 8 && q.q.trim().length <= 200,
    hint: 'أقل من ٨ حروف أو أطول من ٢٠٠',
  },
  {
    name: 'السؤال عربي',
    check: (q) => (q.q.match(ARABIC) || []).length >= 3,
    hint: 'أقل من ٣ حروف عربية',
  },
  {
    name: 'مفيش محارف تحكم أو عزل مدفونة في البيانات',
    check: (q) => !CONTROL.test(q.q) && !q.options.some((o) => CONTROL.test(o)),
    hint: 'العزل بيحصل وقت العرض مش في البنك',
  },
  {
    name: 'مفيش HTML أو ماركداون في النص',
    check: (q) => !MARKUP.test(q.q) && !q.options.some((o) => MARKUP.test(o)),
    hint: 'البوت بيهرب النص بنفسه',
  },
  {
    name: '٤ اختيارات بالظبط وكلهم مش فاضيين',
    check: (q) => q.options.length === 4 && q.options.every((o) => String(o).trim().length > 0),
    hint: 'عدد الاختيارات مش ٤ أو فيه اختيار فاضي',
  },
  {
    name: 'الاختيارات مختلفة عن بعض',
    check: (q) => new Set(q.options.map((o) => String(o).trim())).size === q.options.length,
    hint: 'فيه اختيارين متطابقين',
  },
  {
    name: 'الإجابة الصح واحدة وفي مكانها',
    check: (q) => Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length,
    hint: 'index الإجابة بره الاختيارات',
  },
  {
    name: 'فيه تصنيف ومستوى',
    check: (q) => typeof q.cat === 'string' && q.cat.trim().length > 0 && Number.isFinite(q.level),
    hint: 'سؤال من غير تصنيف أو مستوى',
  },
];

const failures = [];
for (const gate of gates) {
  const bad = BANK.filter((q) => !gate.check(q));
  if (bad.length) failures.push({ gate: gate.name, count: bad.length, hint: gate.hint, examples: bad.slice(0, 3).map((q) => q.q) });
}

// التكرار: نفس السؤال مرتين معناه نفس السؤال بيتسأل تاني بدل ما البنك يتنوّع
const seen = new Map();
const dupes = [];
for (const q of BANK) {
  const key = q.q.trim().replace(/\s+/g, ' ');
  if (seen.has(key)) dupes.push(key);
  else seen.set(key, true);
}
if (dupes.length) failures.push({ gate: 'مفيش سؤال متكرر', count: dupes.length, hint: 'نفس نص السؤال موجود أكتر من مرة', examples: dupes.slice(0, 3) });

if (failures.length) {
  console.error(`❌ بوابات بنك الأسئلة: ${failures.length} بوابة فشلت من ${gates.length + 1} — البنك ${BANK.length} سؤال`);
  for (const f of failures) {
    console.error(`\n- ${f.gate}: ${f.count} سؤال — ${f.hint}`);
    for (const ex of f.examples) console.error(`    مثال: ${ex}`);
  }
  process.exit(1);
}

console.log(`✔ بوابات بنك الأسئلة عدّت: ${BANK.length} سؤال، ${gates.length + 1} بوابة.`);

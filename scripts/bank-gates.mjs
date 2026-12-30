// بوابات جودة على بنك الأسئلة كله — نفس نوع البوابات اللي بوت المناهج بيقيس بيها المحتوى،
// بس هنا على اللي البوت بيبعته فعلًا. أي سؤال بيخالف بوابة، السكربت بيرجّع فشل
// (والـCI والنشر بيقفوا عليه) وبيطبع أول أمثلة عشان الإصلاح يبقى واضح.
import { BANK } from '../src/bank.js';
import { KHYARAK } from '../src/khyarak-data.js';
import { KAT } from '../src/kat-data.js';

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

// ---------------- بوابات «لو خيروك» ----------------
// نفس مبدأ بوابات البنك: أي سؤال ناقص أو مكرر أو شبه سؤال تاني بيوقف النشر.
const khyFailures = [];
{
  const cats = Object.keys(KHYARAK);
  const all = cats.flatMap((c) => KHYARAK[c].map((q) => ({ c, ...q })));
  if (cats.length < 10) khyFailures.push({ gate: 'لو خيروك: ١٠ أقسام على الأقل', count: cats.length, hint: 'الأقسام قلت' });
  const bad = all.filter((q) => typeof q.a !== 'string' || typeof q.b !== 'string' || !q.a.trim() || !q.b.trim() || q.a.trim() === q.b.trim());
  if (bad.length) khyFailures.push({ gate: 'لو خيروك: اختيارين نص ومختلفين', count: bad.length, hint: 'اختيار فاضي أو الاتنين نفس الكلام', examples: bad.slice(0, 3).map((q) => `${q.a} | ${q.b}`) });
  const latin = all.filter((q) => !(q.a.match(ARABIC) || []).length || !(q.b.match(ARABIC) || []).length);
  if (latin.length) khyFailures.push({ gate: 'لو خيروك: الاختيارات عربي', count: latin.length, hint: 'اختيار مش عربي', examples: latin.slice(0, 3).map((q) => `${q.a} | ${q.b}`) });
  const seenK = new Map();
  const dupK = [];
  for (const q of all) {
    const key = (q.a + '|' + q.b).replace(/\s+/g, ' ').trim();
    if (seenK.has(key)) dupK.push(key);
    else seenK.set(key, true);
  }
  if (dupK.length) khyFailures.push({ gate: 'لو خيروك: مفيش سؤال مكرر', count: dupK.length, hint: 'نفس السؤال مرتين', examples: dupK.slice(0, 3) });
  // تشابه: نسبة الكلمات المشتركة (Jaccard) فوق ٠٫٨ يبقى السؤالين شبه بعض
  const norm = (t) => t.replace(/[^\u0621-\u064A0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const toks = (t) => new Set(norm(t).split(' ').filter((w) => w.length > 1));
  const close = [];
  for (let i = 0; i < all.length; i++) {
    const A = toks(all[i].a + ' ' + all[i].b);
    for (let j = i + 1; j < all.length; j++) {
      const B = toks(all[j].a + ' ' + all[j].b);
      let inter = 0;
      for (const w of A) if (B.has(w)) inter++;
      const union = A.size + B.size - inter;
      if (union && inter / union > 0.8) close.push(`${all[i].a} | ${all[i].b} ≈ ${all[j].a} | ${all[j].b}`);
    }
  }
  if (close.length) khyFailures.push({ gate: 'لو خيروك: مفيش سؤالين متشابهين', count: close.length, hint: 'تشابه كلمات فوق ٨٠٪', examples: close.slice(0, 3) });
  const thin = cats.filter((c) => KHYARAK[c].length < 12);
  if (thin.length) khyFailures.push({ gate: 'لو خيروك: ١٢ سؤال على الأقل في كل قسم', count: thin.length, hint: 'قسم فيه أقل من ١٢', examples: thin });
  if (!khyFailures.length) console.log(`✔ بوابات «لو خيروك» عدّت: ${all.length} سؤال، ${cats.length} أقسام، ٦ بوابات.`);
  else {
    console.error(`❌ بوابات «لو خيروك»: ${khyFailures.length} بوابة فشلت — البنك ${all.length} سؤال`);
    for (const f of khyFailures) {
      console.error(`\n- ${f.gate}: ${f.count} — ${f.hint}`);
      for (const ex of f.examples || []) console.error(`    مثال: ${ex}`);
    }
    process.exit(1);
  }
}

// ——— بوابات «كت»: ١٠٠٠٠ سؤال، أربع اختيارات، مفيش تكرار ولا توكن سايب.
{
  const failures2 = [];
  const add = (gate, list, hint) => { if (list.length) failures2.push({ gate, count: list.length, hint, examples: list.slice(0, 3) }); };
  const qs = KAT.map(([q]) => q);
  add('كت: العدد ١٠٠٠٠', KAT.length === 10000 ? [] : [`العدد ${KAT.length}`], 'البنك لازم يبقى ١٠٠٠٠ سؤال');
  add('كت: مفيش سؤال مكرر', qs.filter((q, i) => qs.indexOf(q) !== i), 'نفس نص السؤال مرتين');
  add('كت: السؤال بينتهي بعلامة استفهام', qs.filter((q) => !/[؟?]\s*$/.test(String(q).trim())), 'ضيف «؟» في الآخر');
  add('كت: طول السؤال معقول', qs.filter((q) => String(q).trim().length < 8 || String(q).trim().length > 200), 'أقل من ٨ أو أطول من ٢٠٠');
  add('كت: مفيش توكن سايب', qs.filter((q) => /[{}]/.test(q)), 'توكن {S} أو {HA} فضل في النص');
  add('كت: مفيش ماركاب', qs.filter((q) => /<[^>]+>|\*\*|__|\[[^\]]*\]\(/.test(q)), 'شيل الـHTML والماركداون');
  add('كت: أربع اختيارات', KAT.filter(([, o]) => !Array.isArray(o) || o.length !== 4).map(([q]) => q), 'كل سؤال ٤ اختيارات');
  add('كت: الاختيارات مختلفة', KAT.filter(([, o]) => new Set((o || []).map((x) => String(x).trim())).size !== 4).map(([q]) => q), 'اختيار مكرر جوه نفس السؤال');
  add('كت: طول الاختيار معقول', KAT.filter(([, o]) => (o || []).some((x) => String(x).trim().length < 2 || String(x).trim().length > 40)).map(([q]) => q), 'اختيار أقل من حرفين أو أطول من ٤٠');
  // تشابه: سؤالين بنفس الكلمات تقريبًا (Jaccard فوق ٨٥٪) — بنقارن جوه نفس الموضوع بس
  // عشان المقارنة تفضل سريعة (كل موضوع ~٩٠ سؤال).
  const norm = (t) => String(t).replace(/[^\u0621-\u064A0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const toks = (t) => new Set(norm(t).split(' ').filter((w) => w.length > 1));
  const buckets = new Map();
  for (const q of qs) {
    const t = norm(q).split(' ');
    const key = t[1] || t[0] || '';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(q);
  }
  const close = [];
  for (const list of buckets.values()) {
    for (let i = 0; i < list.length; i++) {
      const A = toks(list[i]);
      for (let j = i + 1; j < list.length; j++) {
        const B = toks(list[j]);
        let inter = 0;
        for (const w of A) if (B.has(w)) inter++;
        const union = A.size + B.size - inter;
        if (union && inter / union > 0.85) close.push(`${list[i]} ≈ ${list[j]}`);
      }
    }
  }
  add('كت: مفيش سؤالين متشابهين', close, 'سؤالين بنفس الكلمات تقريبًا');
  if (!failures2.length) console.log(`✔ بوابات «كت» عدّت: ${KAT.length} سؤال، ${9} بوابات.`);
  else {
    console.error(`❌ بوابات «كت»: ${failures2.length} بوابة فشلت — البنك ${KAT.length} سؤال`);
    for (const f of failures2) {
      console.error(`\n- ${f.gate}: ${f.count} — ${f.hint}`);
      for (const ex of f.examples || []) console.error(`    مثال: ${ex}`);
    }
    process.exit(1);
  }
}

if (failures.length) {
  console.error(`❌ بوابات بنك الأسئلة: ${failures.length} بوابة فشلت من ${gates.length + 1} — البنك ${BANK.length} سؤال`);
  for (const f of failures) {
    console.error(`\n- ${f.gate}: ${f.count} سؤال — ${f.hint}`);
    for (const ex of f.examples) console.error(`    مثال: ${ex}`);
  }
  process.exit(1);
}

console.log(`✔ بوابات بنك الأسئلة عدّت: ${BANK.length} سؤال، ${gates.length + 1} بوابة.`);

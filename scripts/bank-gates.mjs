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

// ——— بوابات «كت»: ١٠٠٠٠ سؤال، أربع اختيارات من نفس النوع، والسؤال عن القارئ مش معلومات عامة.
{
  const failures2 = [];
  const add = (gate, list, hint) => { if (list.length) failures2.push({ gate, count: list.length, hint, examples: list.slice(0, 3) }); };
  const qs = KAT.map(([q]) => String(q));
  const LATIN = /[A-Za-z]{2,}/;
  const NOT_READER = /(بيبيعها|بتبيعها|بيشتريه الناس|الناس بتحب|المصريين بيفضلوا|بيتقال|بيتوارث)/;
  const TRIVIA = /(بيعيش في|بتعيش في|بيتغذى|بيتولد|بيغير لونه|بيسكن في|موطنه|بيتوزع في)/;
  const KIND_WORDS = {
    شخص: ['صلاح', 'ميسي', 'رونالدو', 'شوقي', 'المتنبي', 'جاهين', 'منير', 'دياب', 'فيروز', 'كلثوم', 'محفوظ', 'حكيم', 'زيدان', 'توفيق', 'شادي', 'أحمد', 'محمد', 'كريم', 'عمرو', 'هشام', 'ياسر', 'سارة', 'منى', 'نور', 'حسن', 'حسين', 'إبراهيم', 'مصطفى', 'محمود', 'رمضان', 'سعد', 'عادل', 'إمام', 'تريكة', 'مارادونا', 'نيمار', 'حمدي', 'أيمن', 'خالد', 'وليد', 'سمير', 'فؤاد', 'نبيل', 'ماجد', 'ليلى', 'هدى', 'سلمى', 'رانيا', 'دينا', 'ياسمين', 'شيماء', 'مريم'],
    وقت: ['الصبح', 'الضهر', 'العصر', 'المغرب', 'بالليل', 'نص الليل', 'الفجر', 'الصيف', 'الشتا', 'الربيع', 'الخريف', 'السبت', 'الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
    لون: ['أحمر', 'أزرق', 'أخضر', 'أصفر', 'أسود', 'أبيض', 'رمادي', 'بني', 'بيج', 'كحلي', 'موف', 'وردي', 'دهبي', 'فضي', 'برتقالي', 'تركواز', 'عنابي'],
    رقم: ['واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة', 'عشرة'],
  };
  const bare = (t) => String(t).replace(/[^\u0621-\u064Aa-zA-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const kindOf = (opt) => {
    const o = bare(opt);
    for (const [kind, words] of Object.entries(KIND_WORDS)) if (words.some((w) => o.includes(w))) return kind;
    return null;
  };
  // 2026-12-30 · العدّاد اللي بنقوله لمحمد هو الأسئلة القابلة للعب، مش إجمالي البنك:
  // فيه أسئلة متعلّمة outOfScope (طعمها جامعي) بتفضل في البنك ومش بتلعب.
  const playable = KAT.filter((it) => it?.[2]?.outOfScope !== true);
  const oosCount = KAT.length - playable.length;
  add('كت: البنك القابل للعب مش أقل من ٤٠٠٠ سؤال', playable.length >= 4000 ? [] : [`العدد ${playable.length}`], 'الأسئلة القابلة للعب بس — الحد الأدنى ٤٠٠٠');
  add('كت: كل سؤال معلّم خارج النطاق ليه سبب واضح', KAT.filter((it) => it?.[2]?.outOfScope === true && !/الجامعة|جامعة|الكلية|كلية|محاضرة|محاضرات|التيرم|تيرم|البكالوريوس|بكالوريوس|دكاترة|الدكتور|دكتور|نشاط طلابي|قاعة|تخصص|الترم|طالب/.test(String(it[0]))).map(([q]) => q), 'الفلاج بيتحط لسؤال جامعي بس');
  add('كت: مفيش سؤال مكرر', qs.filter((q, i) => qs.indexOf(q) !== i), 'نفس نص السؤال مرتين');
  add('كت: السؤال بينتهي بعلامة استفهام', qs.filter((q) => !/[؟?]\s*$/.test(q.trim())), 'ضيف «؟» في الآخر');
  add('كت: طول السؤال معقول', qs.filter((q) => q.trim().length < 8 || q.trim().length > 200), 'أقل من ٨ أو أطول من ٢٠٠');
  add('كت: مفيش ماركاب', qs.filter((q) => /<[^>]+>|\*\*|__|\[[^\]]*\]\(/.test(q)), 'شيل الـHTML والماركداون');
  add('كت: أربع اختيارات', KAT.filter(([, o]) => !Array.isArray(o) || o.length !== 4).map(([q]) => q), 'كل سؤال ٤ اختيارات');
  add('كت: الاختيارات مختلفة', KAT.filter(([, o]) => new Set((o || []).map((x) => String(x).trim())).size !== 4).map(([q]) => q), 'اختيار مكرر جوه نفس السؤال');
  add('كت: طول الاختيار معقول', KAT.filter(([, o]) => (o || []).some((x) => String(x).trim().length < 2 || String(x).trim().length > 40)).map(([q]) => q), 'اختيار أقل من حرفين أو أطول من ٤٠');
  add('كت: مفيش حروف لاتينية', KAT.filter(([q, o]) => LATIN.test(q) || (o || []).some((x) => LATIN.test(String(x)))).map(([q]) => q), 'اكتب الاسم بالعربي');
  add('كت: السؤال عن القارئ مش عن محل أو ناس', qs.filter((q) => NOT_READER.test(q)), 'السؤال لازم يكون عن ذوق اللي بيقراه');
  add('كت: مفيش سؤال معلومات عامة', qs.filter((q) => TRIVIA.test(q)), 'دي أسئلة معلومات مش ذوق');
  // سؤال «أ ولا ب؟» بأربع اختيارات قايمة = السؤال مش متطابق مع اختياراته.
  add('كت: مفيش صيغة «أ ولا ب»', qs.filter((q) => /(\sولا\s|\sأم\s)/.test(q)), 'السؤال بياخد أربع اختيارات، مش اختيارين');
  // كلمة ملزوقة: طول غير معقول، أو «كنت/هتكون/بتكون» ملزوقة بفعل بعدها (كنتلعبها).
  add('كت: مفيش كلمات ملزوقة', qs.filter((q) => bare(q).split(/\s+/).some((t) => t.length > 15 || (t.length >= 7 && /^(كنت|هتكون|بتكون)/.test(t)))), 'كلمتين ملزوقين في كلمة');
  add('كت: مفيش «لو قدامك س و ص، تختار إيه»', qs.filter((q) => /^لو قدامك .+ و[^\s]+.*[،,].*(?:تختار|بتختار|هتختار)\s+إيه/.test(q) && /(?:^|\s)و[^\s]+\s+(?:و|أو)\s/.test(q)), 'سؤال بين اختيارين وسط أربع اختيارات');
  // غلطة الموديل المتكررة: «شاي كشري» (أكل وسط مشروبات) و«سمك جمبري» (بحري وسط سمك).
  add('كت: مشروبات من غير أكل وسطها', KAT.filter(([q, o]) => /(مشروب|شاي|قهوة|عصير|مياه|سحلب|نسكافيه|كركديه)/.test(q) && (o || []).some((x) => /(كشري|ملوخية|محشي|كباب|كفتة|بيتزا|شاورما|بامية|ممبار|فتة|رقاق|حواوشي|فطير)/.test(String(x)))).map(([q]) => q), 'أكلة وسط اختيارات مشروب');
  add('كت: سمك مش بحري', KAT.filter(([q, o]) => /سمك/.test(q) && (o || []).some((x) => /(جمبري|سبيط|كابوريا|كالماري|ميديات|محار)/.test(String(x)))).map(([q]) => q), 'جمبري/سبيط وسط اختيارات سمك');
  add('كت: الاختيارات من نفس النوع', KAT.filter(([, o]) => {
    const kinds = (o || []).map(kindOf).filter(Boolean);
    return kinds.length >= 2 && new Set(kinds).size > 1;
  }).map(([q]) => q), 'ممنوع خلط نوعين في نفس السؤال');
  if (!failures2.length) console.log(`✔ بوابات «كت» عدّت: ${playable.length} سؤال قابل للعب (${KAT.length} في البنك، ${oosCount} خارج النطاق)، 18 بوابة.`);
  else {
    console.error(`❌ بوابات «كت»: ${failures2.length} بوابة فشلت — البنك ${KAT.length} سؤال (${playable.length} قابل للعب)`);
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

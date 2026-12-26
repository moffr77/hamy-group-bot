// بنك الأسئلة: حقائق مولّدة من بيانات ثابتة + أسئلة مكتوبة بإيد.
// كل سؤال { q, options[4], answer (index), cat, level }. التوزيع بيتعمل في الكود.
// التقدّم (الأسئلة اللي اتسألت) بيتخزن في KV عشان ما تتكررش.

import { ar } from './voice.js';
import { PACKS } from './bank-data.js';
import { EXTRA_PACKS } from './bank-extra.js';
import { MORE_PACKS } from './bank-more.js';
import { MORE2_PACKS } from './bank-more2.js';
import { MORE3_PACKS } from './bank-more3.js';
import { MORE4_PACKS } from './bank-more4.js';
import { COUNTRIES } from './world-data.js';

const CAPITALS = [
  ['مصر', 'القاهرة'], ['السعودية', 'الرياض'], ['الإمارات', 'أبوظبي'], ['الكويت', 'الكويت'],
  ['قطر', 'الدوحة'], ['البحرين', 'المنامة'], ['عمان', 'مسقط'], ['الأردن', 'عمان'],
  ['لبنان', 'بيروت'], ['سوريا', 'دمشق'], ['العراق', 'بغداد'], ['فلسطين', 'القدس'],
  ['اليمن', 'صنعاء'], ['السودان', 'الخرطوم'], ['ليبيا', 'طرابلس'], ['تونس', 'تونس'],
  ['الجزائر', 'الجزائر'], ['المغرب', 'الرباط'], ['موريتانيا', 'نواكشوط'], ['الصومال', 'مقديشو'],
  ['جيبوتي', 'جيبوتي'], ['فرنسا', 'باريس'], ['ألمانيا', 'برلين'], ['إيطاليا', 'روما'],
  ['إسبانيا', 'مدريد'], ['البرتغال', 'لشبونة'], ['بريطانيا', 'لندن'], ['هولندا', 'أمستردام'],
  ['بلجيكا', 'بروكسل'], ['سويسرا', 'برن'], ['النمسا', 'فيينا'], ['السويد', 'ستوكهولم'],
  ['النرويج', 'أوسلو'], ['الدنمارك', 'كوبنهاجن'], ['فنلندا', 'هلسنكي'], ['اليونان', 'أثينا'],
  ['تركيا', 'أنقرة'], ['روسيا', 'موسكو'], ['أوكرانيا', 'كييف'], ['بولندا', 'وارسو'],
  ['أمريكا', 'واشنطن'], ['كندا', 'أوتاوا'], ['المكسيك', 'مكسيكو سيتي'], ['البرازيل', 'برازيليا'],
  ['الأرجنتين', 'بوينس آيرس'], ['تشيلي', 'سانتياجو'], ['كولومبيا', 'بوجوتا'], ['بيرو', 'ليما'],
  ['الصين', 'بكين'], ['اليابان', 'طوكيو'], ['الهند', 'نيودلهي'], ['باكستان', 'إسلام أباد'],
  ['إندونيسيا', 'جاكرتا'], ['ماليزيا', 'كوالالمبور'], ['تايلاند', 'بانكوك'], ['فيتنام', 'هانوي'],
  ['كوريا الجنوبية', 'سول'], ['أستراليا', 'كانبرا'], ['نيوزيلندا', 'ويلينجتون'], ['جنوب أفريقيا', 'بريتوريا'],
  ['كينيا', 'نيروبي'], ['نيجيريا', 'أبوجا'], ['إثيوبيا', 'أديس أبابا'], ['غانا', 'أكرا'],
];

const ELEMENTS = [
  ['الهيدروجين', 'H'], ['الهيليوم', 'He'], ['الليثيوم', 'Li'], ['الكربون', 'C'],
  ['النيتروجين', 'N'], ['الأكسجين', 'O'], ['الصوديوم', 'Na'], ['الماغنيسيوم', 'Mg'],
  ['الألومنيوم', 'Al'], ['السيليكون', 'Si'], ['الفوسفور', 'P'], ['الكبريت', 'S'],
  ['الكلور', 'Cl'], ['البوتاسيوم', 'K'], ['الكالسيوم', 'Ca'], ['الحديد', 'Fe'],
  ['النحاس', 'Cu'], ['الزنك', 'Zn'], ['الفضة', 'Ag'], ['الذهب', 'Au'],
  ['الزئبق', 'Hg'], ['الرصاص', 'Pb'], ['اليورانيوم', 'U'], ['النيون', 'Ne'],
];

const SPORTS = [
  ['كام لاعب في فريق كورة القدم داخل الملعب؟', ['11', '10', '12', '9'], 0],
  ['كام لاعب في فريق السلة داخل الملعب؟', ['5', '6', '7', '4'], 0],
  ['كام لاعب في فريق الكرة الطايرة؟', ['6', '5', '7', '8'], 0],
  ['كل كام سنة بتتعمل كأس العالم لكورة القدم؟', ['4', '2', '3', '5'], 0],
  ['مين أكتر لاعب فاز بالكرة الذهبية؟', ['ميسي', 'رونالدو', 'بيليه', 'مارادونا'], 0],
  ['إيه اسم الملعب اللي بيلعب فيه الأهلي؟', ['استاد القاهرة', 'برج العرب', 'الدفاع الجوي', 'بتروسبورت'], 0],
  ['كام شوط في مباراة الكورة؟', ['2', '3', '4', '1'], 0],
  ['الأولمبياد بتتعمل كل كام سنة؟', ['4', '2', '3', '5'], 0],
  ['مين بيلعب بضربة «سلام دانك»؟', ['السلة', 'الكورة', 'التنس', 'الطايرة'], 0],
  ['كام نقطة بتساوي الرمية الحرة في السلة؟', ['1', '2', '3', '4'], 0],
];

const SCIENCE = [
  ['إيه أكبر كوكب في المجموعة الشمسية؟', ['المشتري', 'زحل', 'الأرض', 'نبتون'], 0],
  ['إيه أقرب كوكب للشمس؟', ['عطارد', 'الزهرة', 'الأرض', 'المريخ'], 0],
  ['إيه الغاز اللي بنتنفسه؟', ['الأكسجين', 'النيتروجين', 'ثاني أكسيد الكربون', 'الهيدروجين'], 0],
  ['الماء بيتحول لتلج عند كام درجة؟', ['0', '100', '-10', '5'], 0],
  ['إيه أسرع حيوان بري؟', ['الفهد', 'الأسد', 'الحصان', 'الغزال'], 0],
  ['إيه أكبر حيوان على الأرض؟', ['الحوت الأزرق', 'الفيل', 'الزرافة', 'القرش'], 0],
  ['كم عدد عظام جسم الإنسان البالغ؟', ['206', '180', '300', '250'], 0],
  ['إيه العضو المسؤول عن ضخ الدم؟', ['القلب', 'الكبد', 'الرئة', 'الكلية'], 0],
  ['إيه وحدة قياس القوة؟', ['نيوتن', 'جول', 'واط', 'أمبير'], 0],
  ['مين صاحب نظرية النسبية؟', ['أينشتاين', 'نيوتن', 'جاليليو', 'أرخميدس'], 0],
];

const HISTORY = [
  ['في أي سنة قامت الثورة المصرية يناير؟', ['2011', '2010', '2012', '2009'], 0],
  ['مين أول رئيس لمصر بعد الجمهورية؟', ['محمد نجيب', 'جمال عبدالناصر', 'أنور السادات', 'حسني مبارك'], 0],
  ['في أي سنة انتهت الحرب العالمية الثانية؟', ['1945', '1939', '1950', '1940'], 0],
  ['مين بنى الأهرامات؟', ['الفراعنة', 'الرومان', 'الإغريق', 'العثمانيين'], 0],
  ['في أي سنة فتح عمرو بن العاص مصر؟', ['641', '600', '700', '650'], 0],
  ['مين قائد معركة حطين؟', ['صلاح الدين', 'خالد بن الوليد', 'عمرو بن العاص', 'طارق بن زياد'], 0],
  ['مين فتح الأندلس؟', ['طارق بن زياد', 'صلاح الدين', 'عمرو بن العاص', 'سعد بن أبي وقاص'], 0],
  ['إيه أقدم حضارة في مصر؟', ['الفرعونية', 'الرومانية', 'اليونانية', 'العثمانية'], 0],
];

const GEO = [
  ['إيه أطول نهر في العالم؟', ['النيل', 'الأمازون', 'الفرات', 'المسيسيبي'], 0],
  ['إيه أكبر صحراء في العالم؟', ['الصحراء الكبرى', 'الربع الخالي', 'جوبي', 'كالاهاري'], 0],
  ['إيه أكبر محيط في العالم؟', ['الهادي', 'الأطلنطي', 'الهندي', 'المتجمد الشمالي'], 0],
  ['إيه أعلى جبل في العالم؟', ['إيفرست', 'كليمنجارو', 'مونت بلانك', 'الألب'], 0],
  ['إيه أكبر قارة في العالم؟', ['آسيا', 'أفريقيا', 'أوروبا', 'أمريكا الشمالية'], 0],
  ['إيه أصغر قارة؟', ['أستراليا', 'أوروبا', 'أنتاركتيكا', 'أمريكا الجنوبية'], 0],
  ['إيه البحر اللي بيفصل مصر عن السعودية؟', ['البحر الأحمر', 'المتوسط', 'العرب', 'الأحمر الجنوبي'], 0],
  ['إيه عاصمة اليابان؟', ['طوكيو', 'أوساكا', 'كيوتو', 'ناجويا'], 0],
];

const RELIGION = [
  ['كام عدد أركان الإسلام؟', ['5', '4', '6', '7'], 0],
  ['كام عدد الصلوات المفروضة في اليوم؟', ['5', '3', '4', '6'], 0],
  ['في أي شهر بيصوم المسلمون؟', ['رمضان', 'شعبان', 'رجب', 'محرم'], 0],
  ['إيه أول شهر في السنة الهجرية؟', ['محرم', 'رمضان', 'صفر', 'شوال'], 0],
  ['كام جزء في القرآن الكريم؟', ['30', '20', '40', '25'], 0],
  ['إيه أطول سورة في القرآن؟', ['البقرة', 'آل عمران', 'النساء', 'الكهف'], 0],
  ['إيه أقصر سورة في القرآن؟', ['الكوثر', 'الإخلاص', 'الفلق', 'الناس'], 0],
  ['كام عدد ركعات صلاة المغرب؟', ['3', '2', '4', '5'], 0],
];

const ART = [
  ['مين كتب «الحرافيش»؟', ['نجيب محفوظ', 'طه حسين', 'توفيق الحكيم', 'يوسف إدريس'], 0],
  ['مين كتب «الأيام»؟', ['طه حسين', 'نجيب محفوظ', 'عباس العقاد', 'توفيق الحكيم'], 0],
  ['مين رسم الموناليزا؟', ['دافنشي', 'بيكاسو', 'فان جوخ', 'مايكل أنجلو'], 0],
  ['مين كتب «ألف ليلة وليلة»؟', ['مؤلف مجهول', 'نجيب محفوظ', 'الجاحظ', 'ابن خلدون'], 0],
  ['مين رائد الشعر الحر في مصر؟', ['صلاح عبدالصبور', 'أحمد شوقي', 'حافظ إبراهيم', 'المتنبي'], 0],
  ['مين كتب «مقدمة ابن خلدون»؟', ['ابن خلدون', 'ابن سينا', 'الجاحظ', 'ابن رشد'], 0],
];

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** بيحوّل حقيقة + 3 اختيارات غلط لسؤال بأربع اختيارات مرتبة عشوائيًا. */
function four(q, correct, pool, cat, level = 1) {
  // pool ممكن يكون فيه قيم مكررة (عاصمتين بنفس الاسم، عنصرين بنفس الرمز)،
  // ولو سحبنا منهم ٣ عشوائي ممكن يطلع اختيارين متطابقين — والسؤال كان بيتشال
  // بعد كده في dedupe بشكل عشوائي، فالبنك كان بيتغيّر من تشغيل لتشغيل.
  const wrong = shuffle([...new Set(pool.filter((x) => x !== correct))]).slice(0, 3);
  if (wrong.length < 3) return null;
  const options = shuffle([correct, ...wrong]);
  return { q, options, answer: options.indexOf(correct), cat, level };
}

const seenQ = new Set();
function pushUnique(out, q) {
  if (!q) return;
  const key = String(q.q).replace(/[\s\u0640]+/g, ' ').trim();
  if (seenQ.has(key)) return;
  seenQ.add(key);
  out.push(q);
}

function buildBank() {
  const out = [];
  // عواصم كل دول العالم: سؤال لكل دولة
  const allCapitals = COUNTRIES.map((c) => c[1]);
  for (const [name, capital] of COUNTRIES) {
    pushUnique(out, four(`إيه عاصمة ${name}؟`, capital, allCapitals, 'جغرافيا', 1));
  }
  const capitals = CAPITALS.map((c) => c[1]);
  for (const [country, capital] of CAPITALS) {
    pushUnique(out, four(`إيه عاصمة ${country}؟`, capital, capitals, 'جغرافيا', 1));
  }

  // عكس السؤال: العاصمة دي بتاعة أنهي دولة؟ (للعواصم اللي مش متكررة بس)
  const byCapital = new Map();
  for (const [country, capital] of COUNTRIES) {
    if (!byCapital.has(capital)) byCapital.set(capital, []);
    byCapital.get(capital).push(country);
  }
  const allCountries = COUNTRIES.map((c) => c[0]);
  for (const [capital, owners] of byCapital) {
    if (owners.length !== 1) continue; // «عمان» عاصمة الأردن وعُمان دولة — نتجنب اللبس
    pushUnique(out, four(`${capital} عاصمة أنهي دولة؟`, owners[0], allCountries, 'جغرافيا', 1));
  }

  const symbols = ELEMENTS.map((e) => e[1]);
  for (const [name, sym] of ELEMENTS) {
    pushUnique(out, four(`إيه رمز عنصر ${name} في الجدول الدوري؟`, sym, symbols, 'علوم', 2));
  }
  const elementNames = ELEMENTS.map((e) => e[0]);
  for (const [name, sym] of ELEMENTS) {
    pushUnique(out, four(`إيه اسم العنصر اللي رمزه ${sym}؟`, name, elementNames, 'علوم', 2));
  }
  // جدول الضرب: 2..12 (كل واحد بيتولّد كسؤال لوحده)
  for (let a = 2; a <= 12; a += 1) {
    for (let b = 2; b <= 12; b += 1) {
      const right = ar(a * b);
      const pool = [ar(a * b + a), ar(a * b - b), ar(a * b + 1), ar(a * b - 1), ar(a * b + 10)];
      const q = four(`كام ${ar(a)} في ${ar(b)}؟`, right, pool, 'رياضة', 1);
      if (q) out.push(q);
    }
  }
  // جمع وطرح وضرب وقسمة ونسبة — أسئلة حساب سريع كتير
  for (let a = 12; a <= 61; a += 1) {
    for (let b = 7; b <= 26; b += 1) {
      const sum = a + b;
      pushUnique(out, four(`كام ${ar(a)} زائد ${ar(b)}؟`, ar(sum), [ar(sum + 1), ar(sum - 1), ar(sum + 10), ar(sum - 10)], 'حساب', 1));
      if (a > b) {
        const diff = a - b;
        pushUnique(out, four(`كام ${ar(a)} ناقص ${ar(b)}؟`, ar(diff), [ar(diff + 1), ar(diff - 1), ar(diff + 9), ar(diff + 10)], 'حساب', 1));
      }
      const prod = a * b;
      pushUnique(out, four(`كام ${ar(a)} في ${ar(b)}؟`, ar(prod), [ar(prod + a), ar(prod - b), ar(prod + 1), ar(prod - 1)], 'حساب', 2));
      pushUnique(out, four(`كام ${ar(prod)} على ${ar(b)}؟`, ar(a), [ar(a + 1), ar(a - 1), ar(a + 2), ar(a + 10)], 'حساب', 2));
    }
  }
  // نسب مئوية بسيطة
  for (const base of [40, 60, 80, 120, 160, 200, 240, 300, 400, 500]) {
    for (const pct of [10, 25, 50, 75]) {
      const val = (base * pct) / 100;
      pushUnique(out, four(`${ar(pct)} في المية من ${ar(base)} كام؟`, ar(val), [ar(val + 10), ar(val - 10), ar(val + base / 10), ar(val + 5)], 'حساب', 2));
    }
  }
  for (let n = 2; n <= 20; n += 1) {
    const right = ar(n * n);
    const pool = [ar(n * n + n), ar(n * n - n), ar(n * n + 1), ar(n * n - 2)];
    pushUnique(out, four(`كام مربع ${ar(n)}؟`, right, pool, 'رياضة', 1));
  }
  for (const list of [SPORTS, SCIENCE, HISTORY, GEO, RELIGION, ART]) {
    for (const [q, options, answer] of list) {
      pushUnique(out, { q, options, answer, cat: 'عام', level: 1 });
    }
  }
  return out;
}

function importPacks() {
  const out = [];
  for (const pack of [...Object.values(PACKS), ...Object.values(EXTRA_PACKS), ...Object.values(MORE_PACKS), ...Object.values(MORE2_PACKS), ...Object.values(MORE3_PACKS), ...Object.values(MORE4_PACKS)]) {
    for (const [q, correct, w1, w2, w3, level] of pack.rows) {
      // ترتيب عادل بدل sort(() => Math.random() - 0.5) اللي بيدّي توزيع مايل
      const options = shuffle([correct, w1, w2, w3]);
      out.push({ q, options, answer: options.indexOf(correct), cat: pack.cat, level });
    }
  }
  return out;
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const q of list) {
    const key = String(q.q).replace(/[\s\u0640]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    if (!Array.isArray(q.options) || q.options.length < 4) continue;
    if (new Set(q.options).size < 4) continue; // اختيارين متكررين = سؤال بايظ
    if (q.answer < 0 || q.answer > 3) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

export const BANK = dedupe([...buildBank(), ...importPacks()]);

export const CATEGORIES = ['عام', 'دين', 'رياضة', 'جغرافيا', 'تاريخ', 'علوم', 'فن', 'ألغاز', 'مصر', 'حساب'];

/** وزن كل فئة في الاختيار العشوائي — الحساب أقل من 15% بطلب المستخدم. */
export const WEIGHTS = {
  تاريخ: 16,
  جغرافيا: 15,
  عام: 15,
  علوم: 12,
  حساب: 12,
  دين: 10,
  رياضة: 9,
  ألغاز: 7,
  فن: 6,
  مصر: 6,
};

/** كل فئة وعدد أسئلتها — بيتحسب من البنك نفسه. */
export function categoryCounts() {
  const out = {};
  for (const q of BANK) out[q.cat] = (out[q.cat] || 0) + 1;
  return out;
}

/** سؤال عشوائي من فئة (أو أي فئة)، من غير تكرار آخر 7 أيام في نفس الجروب لو الإمكان. */
export async function pickQuestion(env, chatId, category = null, level = null) {
  // من غير فئة محددة: بنختار الفئة الأول بالتساوي، وبعدين سؤال منها.
  // كده الحساب اللي بيتولّد كتير مش بياكل باقي الأنواع.
  if (!category) {
    const cats = [...new Set(BANK.map((x) => x.cat))];
    const total = cats.reduce((sum, c) => sum + (WEIGHTS[c] || 5), 0);
    let roll = Math.random() * total;
    for (const c of cats) {
      roll -= WEIGHTS[c] || 5;
      if (roll <= 0) { category = c; break; }
    }
    if (!category) category = cats[cats.length - 1];
  }
  const pool = BANK.filter((x) => (!category || x.cat === category) && (!level || x.level === level));
  const list = pool.length ? pool : BANK;
  let seen = {};
  try {
    const raw = await env.SETTINGS.get(`qbank:${chatId}`);
    if (raw) seen = JSON.parse(raw);
  } catch {
    seen = {};
  }
  const fresh = list.filter((x) => !seen[questionKey(x)]);
  const pickFrom = fresh.length ? fresh : list;
  return pickFrom[Math.floor(Math.random() * pickFrom.length)];
}

/** اختيار من مجموعة من غير تكرار: بيفضل يختار من اللي ما اتسألش، ولما يخلصوا يبدأ من الأول. */
export async function pickUnseen(env, chatId, pool, key, fingerprint = (x) => String(x)) {
  let seen = {};
  try {
    const raw = await env.SETTINGS.get(key);
    if (raw) seen = JSON.parse(raw);
  } catch {
    seen = {};
  }
  const fresh = pool.filter((x) => !seen[fingerprint(x)]);
  const from = fresh.length ? fresh : pool;
  const chosen = from[Math.floor(Math.random() * from.length)];
  const next = fresh.length ? seen : {}; // خلصوا كلهم: نبدأ من الأول
  next[fingerprint(chosen)] = Date.now();
  try {
    await env.SETTINGS.put(key, JSON.stringify(next));
  } catch {}
  return chosen;
}

/** بصمة السؤال: نفس النص = نفس السؤال، عشان نتتبّع اللي اتسأل. */
export function questionKey(question) {
  return question.q.replace(/\s+/g, ' ').slice(0, 80);
}

/** يسجّل إن السؤال ده اتسأل في الجروب، ويرجع عدد اللي اتسأل قبل كده. */
export async function rememberQuestion(env, chatId, question) {
  // KV عنده حد كتابة يومي. لو عدّى، اللعبة ما تقفش — بنسيب التتبّع ونكمّل.
  try {
    const key = `qbank:${chatId}`;
    const raw = await env.SETTINGS.get(key);
    const seen = raw ? JSON.parse(raw) : {};
    const k = questionKey(question);
    const count = Object.keys(seen).length;
    seen[k] = Date.now();
    await env.SETTINGS.put(key, JSON.stringify(seen));
    return count;
  } catch {
    return -1;
  }
}

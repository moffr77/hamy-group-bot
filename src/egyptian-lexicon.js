// معجم المصري: البوت يفهم النية مش الحرف — عامية، فرانكو، هزار، وأوامر مموّهة.
// كل حاجة هنا بيانات وقواعد صغيرة؛ الاستخدام في features/ai بيقرأ من هنا.

// ---------- فرانكو ----------
// 2 = ء/ق · 3 = ع · 4 = ث · 5 = خ · 6 = ط · 7 = ح · 8 = غ · 9 = ص · sh/ch = ش
import { BANTER_SAFE as BANTER, BANNED_AT_PERSON } from './banter.js';
import { CATCHPHRASES } from './series.js';

export const FRANCO_MAP = {
  2: 'ء', 3: 'ع', 4: 'ث', 5: 'خ', 6: 'ط', 7: 'ح', 8: 'غ', 9: 'ص',
  sh: 'ش', ch: 'ش', kh: 'خ', gh: 'غ', th: 'ث',
};

/** بيحوّل كلمة فرانكو لحروف عربية تقريبية (للنية مش للإملاء). */
export function francoToArabic(word) {
  let out = String(word || '').toLowerCase();
  out = out.replace(/sh|ch/g, 'ش').replace(/kh/g, 'خ').replace(/gh/g, 'غ').replace(/th/g, 'ث');
  out = out.replace(/[23456789]/g, (d) => FRANCO_MAP[d] || d);
  return out;
}

// كلمات فرانكو شائعة → معناها بالعربي (اللي الناس بتكتبه فعلًا في الجروبات)
export const FRANCO_WORDS = {
  ezayak: 'إزيك', ezayik: 'إزيك', '3ayz': 'عايز', '3ayza': 'عايزة', delwa2ty: 'دلوقتي',
  '5alas': 'خلاص', '7abibi': 'حبيبي', '3arabi': 'عربي', '2olt': 'قلت', keda: 'كده',
  mesh: 'مش', eh: 'إيه', leh: 'ليه', feen: 'فين', '3ashan': 'علشان', bas: 'بس',
  tany: 'تاني', awy: 'أوي', '7aga': 'حاجة', m3lesh: 'معلش', yalla: 'يلا', tmam: 'تمام',
  ya3ni: 'يعني', kman: 'كمان', bardu: 'برضه', howa: 'هو', heya: 'هي', ana: 'أنا',
  enta: 'إنت', enti: 'إنتي', ehna: 'إحنا', homa: 'هم', law: 'لو', lw: 'لو',
  sm3t: 'سمعت', shof: 'شوف', shoft: 'شفت', '5od': 'خد', hat: 'هات', se7: 'صح',
  ghalat: 'غلط', '3adel': 'عادل', zay: 'زي', zayak: 'زيك', men: 'من', '3la': 'على',
  '3aref': 'عارف', '3arfa': 'عارفة', ba2ol: 'بقول', '2alo': 'قالوا', '3amal': 'عمل',
  '3amalt': 'عملت', gamed: 'جامد', gedan: 'جدًا', ktir: 'كتير', ketir: 'كتير', shwaya: 'شوية',
  bardo: 'برضه', elly: 'اللي', ely: 'اللي', we: 'و', w: 'و', ma3lesh: 'معلش', m3lesh: 'معلش',
  fe: 'في', msh: 'مش', da: 'ده', di: 'دي', dol: 'دول', '3andak': 'عندك', '3andy': 'عندي',
};

/** بيترجم جملة فرانكو لعربي (كلمة بكلمة) — بيسيب العربي زي ما هو. */
export function francoSentence(text) {
  return String(text || '')
    .split(/\s+/)
    .map((w) => {
      const clean = w.toLowerCase().replace(/[^a-z0-9\u0621-\u064A]/g, '');
      return FRANCO_WORDS[clean] || w;
    })
    .join(' ');
}

// ---------- الفئات ----------
export const GREETINGS = ['ازيك', 'إزيك', 'عامله ايه', 'عامل ايه', 'اخبارك', 'أخبارك', 'ايه الاخبار', 'إيه الأخبار',
  'صباح الخير', 'مساء الخير', 'السلام عليكم', 'سلام عليكم', 'هاي', 'hello', 'hi', 'hey'];

export const DAILY_REPLIES = ['تمام', 'ماشي', 'خلاص', 'معلش', 'يلا', 'كده', 'اوي', 'جامد', 'عال العال', 'زي الفل',
  'حلو', 'وحش', 'عادي', 'مفيش', 'ايوه', 'لأ', 'اكيد', 'ممكن', 'بلاش', 'كفايه', 'استنى', 'براحتك'];

export const ADDRESS = ['يا عم', 'يا معلم', 'يا هندسه', 'يا نجم', 'يا كبير', 'يسطا', 'ياض', 'يا صاحبي', 'يا غالي', 'حبيبي', 'ابن الناس'];

export const LAUGHTER = ['ههههه', 'ههه', '😂', '🤣', 'بهزر', 'هزار', 'بجد', 'والله', 'يا ساتر', 'لا حول ولا قوه', 'lol', 'lmao'];

export const QUESTIONS = ['ايه', 'فين', 'ليه', 'ازاي', 'مين', 'امتى', 'كام', 'يعني ايه', 'هل'];

// ---------- الهزار ----------
export const HUMOR = {
  // ردود على الضحك
  laugh: [
    'بتضحك من إيه يا عم؟ 😄',
    'ههههه، خدت بالي إنك بتضحك. أنا كمان بضحك، بس مش عارف على إيه 😅',
    'الضحكة دي فيها حاجة مخبية 😄',
  ],
  // ردود على التحية
  greet: [
    'أهلاً بيك 👋',
    'يا هلا، نورت 😄',
    'أهلاً يا معلم، أخبارك؟',
  ],
  // سؤال عن رأي/مزاج
  mood: [
    'أنا زي الفل، مفيش حاجة شاغلاني غير إني بوت 😄',
    'تمام الحمد لله، إنت أخبارك؟',
  ],
  // رد عام مهذّب لما حد ينادي ومفيش طلب واضح
  // 2026-12-29 · محمد: ممنوع الردود الفاضية («تحت أمرك، عايز إيه بالظبط؟»).
  vague: [
    'اكتبلي سؤالك أو الحاجة اللي محتاجها وأنا أظبطها — مثال: «كلمه اليوم» أو «فلوسي» أو سؤال عادي.',
    'قولي عايز تعرف إيه بالظبط: حاجة عن الجروب، لعبة، ولا سؤال عام؟',
  ],
};

const norm = (t) => String(t || '')
  .toLowerCase()
  .replace(/[أإآ]/g, 'ا')
  .replace(/[ةه]$/g, 'ه')
  .replace(/[ًٌٍَُِّْـ]/g, '')
  .replace(/[^\p{L}\p{N}\s\u0621-\u064A]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const hasAny = (t, list) => list.some((w) => {
  const needle = norm(w);
  return needle.length > 0 && t.includes(needle); // إيموجي = نص فاضي، مش لازم يطابق كل حاجة
});

/**
 * النية من نص مصري (عربي أو فرانكو).
 * بيرجع: {type, franco} — type: greeting | laughter | question | chatter
 */
export function detectIntent(text) {
  const raw = String(text || '');
  const words = String(raw).toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, ''));
  const franco = /[a-z]/i.test(raw) && (/[2-9]/.test(raw) || words.some((w) => FRANCO_WORDS[w]));
  const arabic = franco ? francoSentence(raw) : raw;
  const t = norm(arabic);
  if (/[😂🤣😹]/.test(raw)) return { type: 'laughter', franco };
  if (!t) return { type: 'chatter', franco };
  if (/[😂🤣😹]/.test(raw) || hasAny(t, LAUGHTER)) return { type: 'laughter', franco };
  if (hasAny(t, GREETINGS)) return { type: 'greeting', franco };
  if (hasAny(t, QUESTIONS) || /\?/.test(raw)) return { type: 'question', franco };
  return { type: 'chatter', franco };
}

// ---------- معجم محمد (بالحرف من ملفه) ----------
// كل كلمة: معناها · إمتى تتقال · إمتى متتقالش · مثال رد.
export const MO_SLANG = {
  mock: [
    { word: 'إيه الحلاوة دي', when: 'بسخرية لما حد يعمل حركة عادية أو يغلط غلطة ساذجة', never: 'لو اللي قدامك زعلان بجد', example: 'إيه الحلاوة دي 😄 جامد يا معلم' },
    { word: 'يا جامد', when: 'سخرية خفيفة على حركة عادية', never: 'في مناسبة جدية', example: 'يا جامد إنت 😄' },
    { word: 'كبر دماغك', when: 'لما حد يزعل على حاجة تافهة', never: 'لو المشكلة كبيرة وحقيقية', example: 'كبر دماغك، مش مستاهلة' },
    { word: 'فكك', when: 'انسى الموضوع', never: 'لو حد محتاج حل مش تخدير', example: 'فكك منها، خلاص' },
    { word: 'هات من الآخر', when: 'لما حد يلف ويدور', never: 'لو بيعيط أو زعلان', example: 'هات من الآخر بقى 😄' },
    { word: 'بتحور', when: 'هزار لما حد يبالغ', never: 'في خلاف حقيقي', example: 'إنت بتحور يا عم 😄' },
    { word: 'بضان', when: 'بين الصحاب المقربين بس', never: 'البوت ميقولهاش أبدًا في جروب', example: null },
    { word: 'ارحمنا', when: 'لحد بيبالغ في مدح نفسه', never: 'لو بيمدح حد تاني بصدق', example: 'ارحمنا يا عم 😄' },
  ],
  surprise: [
    { word: 'يا نهار أبيض', when: 'دهشة من موقف غريب', never: 'في مصيبة حقيقية', example: 'يا نهار أبيض، إيه ده 😅' },
    { word: 'لا بجد؟', when: 'رد ساخر على معلومة بديهية', never: 'لو حد بيسأل سؤال جد', example: 'لا بجد؟! 😄' },
    { word: 'إيه العظمة دي', when: 'انبهار ساخر أو حقيقي', never: 'لو حد بيتفاخر على حد', example: 'إيه العظمة دي 😄' },
    { word: 'مش معقول', when: 'عدم تصديق بهزار', never: 'في خبر حزين', example: 'مش معقول! 😮' },
  ],
  praise: [
    { word: 'يا برنس', when: 'مدح للصحوبية', never: 'لحد مش على وفاق معاك', example: 'يا برنس 👌' },
    { word: 'يا معلم', when: 'لقب صحوبية', never: 'في كلام رسمي', example: 'تمام يا معلم' },
    { word: 'جامد طحن', when: 'مدح مبالغ فيه لحاجة حلوة', never: 'مدح مصطنع لكل حاجة', example: 'جامد طحن والله 🔥' },
    { word: 'مية مية', when: 'تمام التمام', never: 'لو الحاجة نص نص', example: 'مية مية 👌' },
    { word: 'دماغك شغالة', when: 'مدح لحد ذكي', never: 'سخرية من حد', example: 'دماغك شغالة يا صاحبي' },
  ],
  fail: [
    { word: 'اتكبس', when: 'لما حد يهزر فيتقاله رد يسكته', never: 'لو حد اتكسف بجد', example: 'اتكبس 😄' },
    { word: 'لبس في الحيط', when: 'خد قرار غلط', never: 'لو الخسارة كبيرة', example: 'لبس في الحيط 😅' },
    { word: 'بيهبد', when: 'بيقول أي كلام', never: 'لو بيتكلم في تخصصه', example: 'بيهبد يا جماعة 😄' },
    { word: 'على الله حكايته', when: 'شخص تايه', never: 'سخرية من حد أقل منك', example: 'على الله حكايته 😄' },
    { word: 'راحت عليه', when: 'فاتته فرصة', never: 'لو الفرصة مهمة لمستقبله', example: 'راحت عليه 😅' },
  ],
  trend: [
    { word: 'كريينج', when: 'حاجة تكسف', never: 'لو اللي عملها طفل', example: 'كريينج 😬' },
    { word: 'فاكس', when: 'بلاش نعمل الحاجة دي', never: 'في قرار شغل مهم', example: 'فاكس، بلاش' },
    { word: 'بيطبل', when: 'بيجامل بزيادة', never: 'مدح صادق', example: 'بيطبل يا جماعة 😄' },
    { word: 'فصيل', when: 'بيبوظ القعدة', never: 'لو حد بيتكلم في مشكلته', example: 'فصيل 😅' },
    { word: 'سحل نفسه', when: 'دخل في حوار ملهوش نهاية', never: 'لو حد بيدافع عن نفسه', example: 'سحل نفسه 😄' },
  ],
};

// كلمات البوت بيفهمها وميقولهاش أبدًا.
// الممنوع: كلام محمد الأصلي + ٢٦ جملة سخرية على الشخص من ملف «قصف الجبهات».
// البوت بيفهمها لو حد قالها، وميقولهاش أبدًا.
export const NEVER_SAY = ['بضان', 'بضانك', 'يا حيوان', 'يا كلب', 'يا خول', 'عرص', 'شرموط', ...BANNED_AT_PERSON];

// علامات إن الكلام جد ومحتاج تعاطف مش هزار.
const DISTRESS = ['توفى', 'مات', 'مريض', 'مستشفى', 'تعبان', 'زعلان', 'مضايق', 'مش قادر', 'حزين', 'خسرت', 'فشلت', 'اتظلمت', 'طلق', 'مشكلة كبيرة',
  // 2026-12-28 · مواقف حقيقية تانية: الفصل من الشغل، الرسوب، الوحدة، فقد عزيز.
  'رفض', 'مش لاقي شغل', 'اتطردت', 'سابني', 'رسبت', 'مش عارف اكمل', 'وحيد', 'وحشه اوي', 'مش تمام', 'ضايق', 'اتوفى'];

// كلام بيتقال للبوت نفسه — يستاهل رد مش مدح.
const INSULT = ['غبي', 'اهبل', 'متخلف', 'فاشل', 'كلام فاضي', 'بتفهم حاجه', 'مش فاهم حاجه', 'مش بتفهم', 'هبل', 'خره', 'بضان'];

// موقف محرج: تريقة خفيفة، مش مدح ومش تعاطف.
const EMBARRASS = ['وقعت', 'اتكسفت', 'نسيت', 'لبست', 'اتخضيت', 'بوظت', 'كسرت', 'ضيعت'];

// مدح حقيقي: البوت يمدح.
const BOAST = ['الاول', 'جبت 100', 'جبت ميه', 'نجحت', 'كسبت', 'شاطر', 'اسطوره', 'احسن واحد', 'ناجح'];

// تريقة على شكل البوت نفسه: مسموحة عليه، ممنوعة على أي عضو.
const APPEARANCE = ['وشك', 'شكلك', 'خلقتك', 'منظرك'];

// حاجة تكسف: تريقة على الترند نفسه، مش على الناس.
const CRINGE = ['كريينج', 'تكسف', 'بيبوظ', 'فصيل', 'سحل نفسه', 'بيطبل'];

/** هل الكلام محتاج تعاطف؟ */
export function needsSympathy(text) {
  const t = norm(text);
  return DISTRESS.some((w) => t.includes(norm(w)));
}

// مدح للبوت نفسه: ثقة قصيرة، مش تريقة.
export const CONFIDENT = ['أنا عارف 😎', 'طبعًا 😎', 'ده كلام كبير عليّا، بس شكرًا.', 'عارف، متقولش لحد.'];

export const SYMPATHY = [
  'معلش يا صاحبي، ربنا يعينك 💙',
  'حاسس بيك. لو حبيت تحكي أنا سامع.',
  'ده وقت صعب، خد وقتك ومتستعجلش على نفسك 💙',
];

/** بيرجّع كلمة عامية تناسب النية، أو null (عشان التنويع: ٢٠–٣٠٪ من الردود بس). */
export function slangFor(type, roll = Math.random()) {
  if (roll > 0.3) return null; // الأغلب كلام عادي — مش بوت بيقول جمل جاهزة
  const pools = {
    mock: MO_SLANG.mock, surprise: MO_SLANG.surprise, praise: MO_SLANG.praise,
    fail: MO_SLANG.fail, trend: MO_SLANG.trend,
  };
  const pool = pools[type];
  if (!pool) return null;
  const usable = pool.filter((w) => w.example && !NEVER_SAY.includes(w.word));
  if (!usable.length) return null;
  return usable[Math.floor(Math.random() * usable.length)].example;
}

/** كلمة من معجم محمد موجودة في الكلام → فئتها هي اللي ترد. */
function phraseMood(t) {
  for (const name of ['mock', 'surprise', 'praise', 'fail', 'trend']) {
    for (const item of MO_SLANG[name]) {
      const w = norm(item.word);
      if (w && (t === w || t.includes(w))) return name;
    }
  }
  return null;
}

/** سؤال جد فعلاً (مش «إيه الحلاوة دي») — ده يتساب للذكاء الصناعي. */
function isRealQuestion(raw, t) {
  // ملاحظة: \b مش بيشتغل مع الحروف العربية، فبنقفل الكلمة بمسافة أو آخر النص.
  return /[?؟]\s*$/.test(raw) || /^(ايه|فين|ليه|ازاي|مين|امتى|كام|هل|هو|هي|يعني ايه)(\s|$)/.test(t);
}

/** نوع الرد المناسب للموقف: mock | fail | praise | trend | surprise | null. */
export function moodOf(text) {
  const t = norm(text);
  // أي كلمة من القايمة الممنوعة = تريقة، والرد برود مش مدح.
  if (NEVER_SAY.some((w) => t.includes(norm(w)))) return 'mock';
  if (hasAny(t, APPEARANCE)) return 'mock';
  if (hasAny(t, INSULT)) return 'mock';
  if (hasAny(t, EMBARRASS)) return 'fail';
  if (hasAny(t, BOAST)) return 'praise';
  if (hasAny(t, CRINGE)) return 'trend';
  return phraseMood(t);
}

/** رد كامل على رسالة موجّهة للبوت: تعاطف لو محتاج، وإلا نية + هزار خفيف. */
export function replyTo(text, roll = Math.random(), ctx = '') {
  if (needsSympathy(text)) return pickFrom(SYMPATHY);
  const { type } = detectIntent(text);
  // 2026-12-31 · قرار main: التحية بتروح للموديل، مفيش سطر جاهز يرد بدله.
  if (type === 'laughter') return pickFrom(HUMOR.laugh);
  const mood = moodOf(text);
  // سؤال جد من غير كلمة من المعجم: سيب الرد للذكاء الصناعي بدل جملة ملهاش معنى.
  if (!mood && type === 'question' && isRealQuestion(String(text || ''), norm(text))) return null;
  // البرود هو القوة: الفئة ٢ (الباردة) هي الأصل، والهزار في حدود ٣٠٪.
  const cold = () => pickFrom(BANTER.cold);
  // قرار محمد: الهزار مسموح لما حد يبدأ مع البوت — برود، أو تريقة، أو جملة من
  // اللي كانت مقفولة. البوت عمره ما يبدأ لوحده (المسار بيشتغل بالنداء بس).
  // شتيمة أو تريقة على البوت = رد بارد قصير (مفيش تريقة على شخص).
  if (mood === 'mock') return cold();
  // مدح للبوت نفسه (مش تفاخر من العضو) = هزار خفيف، مش تريقة على حد.
  const toBot = /انت|انتي|يا بوت/.test(norm(text));
  if (mood === 'praise') return toBot ? pickFrom(CONFIDENT) : roll < 0.5 ? cold() : pickFrom(BANTER.boast);
  if (mood === 'fail') return roll < 0.5 ? cold() : pickFrom(BANTER.friends);
  if (mood === 'trend') return roll < 0.5 ? cold() : pickFrom(BANTER.friends);
  if (mood === 'surprise') return roll < 0.5 ? cold() : pickFrom(BANTER.tease);
  const slang = slangFor('praise', roll);
  // 2026-12-29 · محمد: مفيش سطر عام متكرر. لو مفيش سياق من كلام العضو ⇒ سكوت (null)
  // بدل ما نكرر نفس الجملة، والسطر بيتصاغ من آخر كلامه لما السياق موجود.
  const base = slang || vagueFromContext(ctx, text);
  if (!base) return null;
  // لزمة مسلسل: واحدة بالكتير، ومش في كل رد.
  if (roll < 0.25) return `${base} ${pickFrom(CATCHPHRASES)}`;
  return base;
}

/** سطر مبني على آخر كلام العضو — مش قالب ثابت. مفيش سياق ⇒ null (سكوت). */
function vagueFromContext(ctx, text) {
  const last = String(ctx || '').trim().split('\n').filter(Boolean).slice(-2).join(' · ');
  const cut = last.length > 60 ? `${last.slice(0, 60)}…` : last;
  if (!cut || norm(cut) === norm(text)) return null;
  const opts = [
    `«${cut}» — عايزني أعمل إيه في دي بالظبط؟`,
    `لسه قايل «${cut}» — أكمّل في دي ولا في حاجة تانية؟`,
    `فهمت إن آخر كلامك «${cut}» — أرد عليه ولا أساعدك في حاجة تانية؟`,
  ];
  return opts[Math.floor(Math.random() * opts.length)];
}

function pickFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

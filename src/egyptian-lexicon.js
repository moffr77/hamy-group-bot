// معجم المصري: البوت يفهم النية مش الحرف — عامية، فرانكو، هزار، وأوامر مموّهة.
// كل حاجة هنا بيانات وقواعد صغيرة؛ الاستخدام في features/ai بيقرأ من هنا.

// ---------- فرانكو ----------
// 2 = ء/ق · 3 = ع · 4 = ث · 5 = خ · 6 = ط · 7 = ح · 8 = غ · 9 = ص · sh/ch = ش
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
  vague: [
    'تحت أمرك، عايز إيه بالظبط؟',
    'أنا سامعك، قول 👂',
    'معاك، اسأل أو اكتب أمر.',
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

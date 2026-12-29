// ألعاب سريعة بأوامر دارك الحرفية: النرد · روليت · الخيل · الرياضيات.
// كلها بكود بس — مفيش أصول ولا APIs. الألعاب التفاعلية بتستخدم أزرار (callback) وتعدّل نفس الرسالة.
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rnd = (n) => Math.floor(Math.random() * n);

const WORD = ['واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة'];
const DICE_FACE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

/** النرد — رقم عشوائي زي زهر حقيقي. */
export async function rollDice(env, chatId) {
  const a = 1 + rnd(6);
  const b = 1 + rnd(6);
  const total = a + b;
  return sendMessage(
    env,
    chatId,
    `🎲 <b>النرد</b>\n${DICE_FACE[a - 1]} ${DICE_FACE[b - 1]}\nالمجموع: <b>${ar(total)}</b> (${WORD[a - 1]} + ${WORD[b - 1]})`,
  );
}

const ROULETTE = [
  ['🟢', 'ربحت ٣ نقط', 3],
  ['🔴', 'خسرت ٢ نقط', -2],
  ['🟡', 'ربحت ١ نقطة', 1],
  ['⚪', 'مفيش حاجة النهاردة', 0],
  ['💎', 'الجاكبوت! ٥ نقط', 5],
];

export async function spinRoulette(env, chatId) {
  const [icon, text, points] = pick(ROULETTE);
  const lines = ['🎡 <b>روليت</b>', RULE, `${icon} ${text}`];
  if (points) lines.push(`<i>النقط بتتحسب في الألعاب اللي بعدها.</i>`);
  return sendMessage(env, chatId, lines.join('\n'));
}

const HORSES = ['🐎 الأصيل', '🐎 الصاروخ', '🐎 النمر', '🐎 الشبح'];

export async function horseRace(env, chatId) {
  const winner = rnd(HORSES.length);
  const lines = ['🏇 <b>سباق الخيل</b>', RULE];
  HORSES.forEach((h, i) => {
    const steps = i === winner ? 10 : 4 + rnd(5);
    lines.push(`${h}: ${'▬'.repeat(Math.max(1, steps))} ${i === winner ? '🏁' : ''}`);
  });
  lines.push(RULE, `الفايز: <b>${HORSES[winner]}</b>`);
  return sendMessage(env, chatId, lines.join('\n'));
}

const OPS = [
  () => {
    const a = 2 + rnd(20);
    const b = 2 + rnd(20);
    return { q: `${a} + ${b}`, answer: a + b };
  },
  () => {
    const a = 10 + rnd(40);
    const b = 1 + rnd(9);
    return { q: `${a} − ${b}`, answer: a - b };
  },
  () => {
    const a = 2 + rnd(9);
    const b = 2 + rnd(9);
    return { q: `${a} × ${b}`, answer: a * b };
  },
];

/** الرياضيات — سؤال بحساب و٤ اختيارات، والإجابة بتعدّل نفس الرسالة. */
export async function mathGame(env, chatId) {
  const { q, answer } = pick(OPS)();
  const options = new Set([answer]);
  while (options.size < 4) {
    const delta = 1 + rnd(9);
    options.add(Math.random() < 0.5 ? answer + delta : Math.max(0, answer - delta));
  }
  const list = [...options].sort(() => Math.random() - 0.5);
  const buttons = list.map((v, i) => ({ text: ar(v), callback_data: `fg:m:${i}:${v === answer ? 1 : 0}` }));
  return sendMessage(env, chatId, `🧮 <b>الرياضيات</b>\n${RULE}\nكام يساوي: <b>${q}</b> ؟`, {
    reply_markup: { inline_keyboard: [buttons.slice(0, 2), buttons.slice(2, 4)] },
  });
}

/** أزرار الألعاب السريعة — بترجّع true لو اتعاملت مع الضغطة. */
export async function fastGameCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('fg:')) return false;
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  if (!chatId || !messageId) return false;
  const parts = data.split(':');
  if (parts[1] !== 'm') return false;
  const correct = parts[3] === '1';
  const who = cq.from?.first_name || 'لاعب';
  const base = String(cq.message?.text || '').split('\n').slice(0, 2).join('\n');
  const text = correct
    ? `${base}\n\n✅ ${who} جابها صح!`
    : `${base}\n\n❌ ${who} غلط — جرّبوا تاني.`;
  await editMessage(env, chatId, messageId, text).catch(() => null);
  await answerCallback(env, cq.id, correct ? 'صح ✅' : 'غلط ❌').catch(() => null);
  return true;
}


// ---------------- بنوك بسيطة للألعاب السريعة ----------------

// العكس: كلمة ← ضدها.
const OPPOSITE = [
  ['كبير', 'صغير'], ['طويل', 'قصير'], ['سريع', 'بطيء'], ['حار', 'بارد'],
  ['نظيف', 'وسخ'], ['قوي', 'ضعيف'], ['غني', 'فقير'], ['سعيد', 'زعلان'],
  ['فوق', 'تحت'], ['يمين', 'شمال'], ['قديم', 'جديد'], ['صعب', 'سهل'],
  ['خفيف', 'تقيل'], ['واسع', 'ضيق'], ['قبل', 'بعد'], ['ليل', 'نهار'],
  ['فتح', 'قفل'], ['ضحك', 'عيط'], ['نجاح', 'فشل'], ['كسب', 'خسر'],
  ['حلو', 'وحش'], ['قريب', 'بعيد'], ['ساكت', 'كلامه كتير'], ['صاحي', 'نايم'],
];

// مفرد ← جمع.
const PLURAL = [
  ['كتاب', 'كتب'], ['بيت', 'بيوت'], ['ولد', 'أولاد'], ['بنت', 'بنات'],
  ['قلم', 'أقلام'], ['باب', 'أبواب'], ['شجرة', 'شجر'], ['مدرسة', 'مدارس'],
  ['شارع', 'شوارع'], ['عصفور', 'عصافير'], ['كرسي', 'كراسي'], ['مفتاح', 'مفاتيح'],
  ['صورة', 'صور'], ['تلميذ', 'تلاميذ'], ['طالب', 'طلبة'], ['جبل', 'جبال'],
  ['نهر', 'أنهار'], ['سماء', 'سماوات'], ['مدينة', 'مدن'], ['قرية', 'قرى'],
];

// المختلف: مجموعات، والغريب هو اللي مش من نفس النوع.
const ODD = [
  [['تفاح', 'موز', 'عنب', 'عربية'], 'عربية'],
  [['قطة', 'كلب', 'حصان', 'طماطم'], 'طماطم'],
  [['قلم', 'ورقة', 'كشكول', 'فراخ'], 'فراخ'],
  [['مصر', 'السعودية', 'تونس', 'القاهرة'], 'القاهرة'],
  [['عربية', 'طيارة', 'مركب', 'شمس'], 'شمس'],
  [['شتا', 'صيف', 'ربيع', 'سبت'], 'سبت'],
  [['مدرسة', 'مستشفى', 'مسجد', 'موبايل'], 'موبايل'],
  [['أحمر', 'أخضر', 'أزرق', 'حلو'], 'حلو'],
  [['محمد صلاح', 'أم كلثوم', 'نجيب محفوظ', 'القاهرة'], 'القاهرة'],
  [['بحر', 'نهر', 'ترعة', 'جبل'], 'جبل'],
  [['عيش', 'رز', 'مكرونة', 'شاي'], 'شاي'],
  [['عيون', 'ودان', 'مناخير', 'جزمة'], 'جزمة'],
];

// رتب: كلمة متبعترة واللاعب يرجعها.
const SCRAMBLE = ['مدرسة', 'شمس', 'كتاب', 'مفتاح', 'مستشفى', 'قهوة', 'مطبخ', 'نافذة', 'صحراء', 'مكتبة', 'سيارة', 'طائرة'];

// الذاكرة: أزواج إيموجي.
const MEMORY_ICONS = ['🍎', '🌙', '⚽', '🐟', '🌹', '🚀', '🎈', '🍌'];

const scramble = (word) => {
  const letters = [...word];
  for (let i = letters.length - 1; i > 0; i -= 1) {
    const j = rnd(i + 1);
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  const out = letters.join(' ');
  return out === [...word].join(' ') ? scramble(word) : out;
};

const fourButtons = (answer, wrongs) => {
  const options = [answer, ...wrongs.filter((w) => w !== answer).slice(0, 3)];
  const list = [...new Set(options)].sort(() => Math.random() - 0.5);
  const buttons = list.map((v, i) => ({ text: v, callback_data: `fg:m:${i}:${v === answer ? 1 : 0}` }));
  return { inline_keyboard: [buttons.slice(0, 2), buttons.slice(2, 4)] };
};

/** سؤال اختيارات من بنك: بيرجّع رسالة فيها ٤ أزرار. */
export async function quizFromBank(env, chatId, { title, prompt, answer, wrongs }) {
  return sendMessage(env, chatId, `${title}\n${RULE}\n${prompt}`, { reply_markup: fourButtons(answer, wrongs) });
}

export async function playOpposite(env, chatId) {
  const [word, answer] = pick(OPPOSITE);
  const wrongs = OPPOSITE.filter(([w]) => w !== word).map(([, a]) => a);
  return quizFromBank(env, chatId, { title: '🔄 <b>العكس</b>', prompt: `إيه عكس «${word}»؟`, answer, wrongs });
}

export async function playPlural(env, chatId) {
  const [word, answer] = pick(PLURAL);
  const wrongs = PLURAL.filter(([w]) => w !== word).map(([, a]) => a);
  return quizFromBank(env, chatId, { title: '📚 <b>مفرد وجمع</b>', prompt: `إيه جمع «${word}»؟`, answer, wrongs });
}

export async function playOdd(env, chatId) {
  const [group, answer] = pick(ODD);
  const shuffled = [...group].sort(() => Math.random() - 0.5);
  return quizFromBank(env, chatId, { title: '🧩 <b>المختلف</b>', prompt: `مين المختلف؟ ${shuffled.join(' · ')}`, answer, wrongs: group });
}

export async function playScramble(env, chatId) {
  const word = pick(SCRAMBLE);
  return quizFromBank(env, chatId, { title: '🔤 <b>رتب</b>', prompt: `رتّب الحروف: <b>${scramble(word)}</b>`, answer: word, wrongs: SCRAMBLE.filter((w) => w !== word) });
}

/** الذاكرة: لوحة ٨ أزواج (١٦ خانة) وأول ما الاتنين يتطابقوا بيفضلوا مكشوفين. */
export async function startMemory(env, chatId) {
  const deck = [...MEMORY_ICONS, ...MEMORY_ICONS].sort(() => Math.random() - 0.5);
  const rows = [];
  for (let i = 0; i < 16; i += 4) {
    rows.push(deck.slice(i, i + 4).map((icon, k) => ({ text: '❔', callback_data: `fg:k:${i + k}` })));
  }
  return sendMessage(env, chatId, `🧠 <b>الذاكرة</b>\n${RULE}\nدوس على خانتين متشابهين.`, {
    reply_markup: { inline_keyboard: rows },
  });
}


// ---------------- فين الخاتم ----------------
// كل خطوة رسالة جديدة (مش تعديل) — زي دارك بالحرف.

export async function ringStart(env, chatId, streak = 0) {
  const hands = [2, 3, 4, 5].map((n) => ({ text: String(n), callback_data: `rg:h:${n}:${streak}` }));
  return sendMessage(env, chatId, `💍 <b>فين الخاتم؟</b>\n${RULE}\nاختار عدد الأيادي — أيادي أكتر = أصعب وسلسلة أغلى.\nسلسلتك: <b>${ar(streak)}</b>`, {
    reply_markup: { inline_keyboard: [hands] },
  });
}

async function ringGuess(env, chatId, hands, correct, streak) {
  const row = [];
  for (let i = 1; i <= hands; i += 1) row.push({ text: String(i), callback_data: `rg:g:${hands}:${i === correct ? 1 : 0}:${correct}:${streak}` });
  return sendMessage(env, chatId, `💍 الخاتم في انهي ايد؟ (${ar(hands)} أيادي)`, {
    reply_markup: { inline_keyboard: [row] },
  });
}

export async function ringCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('rg:')) return false;
  const chatId = cq.message?.chat?.id;
  if (!chatId) return false;
  const parts = data.split(':');
  const who = cq.from?.first_name || 'لاعب';

  if (parts[1] === 'h') {
    const hands = Number(parts[2]) || 2;
    const streak = Number(parts[3]) || 0;
    const correct = 1 + rnd(hands);
    await ringGuess(env, chatId, hands, correct, streak);
    await answerCallback(env, cq.id, 'يلا دور').catch(() => null);
    return true;
  }

  if (parts[1] === 'again') {
    const hands = Number(parts[2]) || 2;
    const streak = Number(parts[3]) || 0;
    await ringStart(env, chatId, streak);
    await answerCallback(env, cq.id, 'من جديد').catch(() => null);
    return true;
  }

  if (parts[1] === 'g') {
    const hands = Number(parts[2]) || 2;
    const ok = parts[3] === '1';
    const correct = Number(parts[4]) || 1;
    const streak = Number(parts[5]) || 0;
    if (ok) {
      const next = streak + 1;
      await sendMessage(env, chatId, `✅ ${who} لقاه! سلسلتك بقت <b>${ar(next)}</b> (${ar(hands)} أيادي).`, {
        reply_markup: { inline_keyboard: [[{ text: '🔁 تاني', callback_data: `rg:again:${hands}:${next}` }, { text: '⚙️ الصعوبه', callback_data: `rg:h:2:${next}` }]] },
      });
      await answerCallback(env, cq.id, 'صح ✅').catch(() => null);
    } else {
      await sendMessage(env, chatId, `😅 لا! الخاتم كان في الايد رقم <b>${ar(correct)}</b>.`, {
        reply_markup: { inline_keyboard: [[{ text: '🔁 تاني', callback_data: `rg:again:${hands}:0` }, { text: '⚙️ الصعوبه', callback_data: `rg:h:2:0` }]] },
      });
      await answerCallback(env, cq.id, 'غلط ❌').catch(() => null);
    }
    return true;
  }
  return false;
}

/** أوامر الألعاب السريعة. */
export async function handleFastGames(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['النرد', 'نرد', 'dice', 'زهر'].includes(raw)) {
    await rollDice(env, chatId);
    return true;
  }
  if (['روليت', 'الروليت', 'roulette'].includes(raw)) {
    await spinRoulette(env, chatId);
    return true;
  }
  if (['الخيل', 'خيل', 'سباق الخيل'].includes(raw)) {
    await horseRace(env, chatId);
    return true;
  }
  if (['الرياضيات', 'رياضيات', 'حساب'].includes(raw)) {
    await mathGame(env, chatId);
    return true;
  }
  if (['العكس', 'عكس'].includes(raw)) {
    await playOpposite(env, chatId);
    return true;
  }
  if (['مفرد وجمع', 'مفرد', 'جمع'].includes(raw)) {
    await playPlural(env, chatId);
    return true;
  }
  if (['المختلف', 'مختلف'].includes(raw)) {
    await playOdd(env, chatId);
    return true;
  }
  if (['رتب', 'رتب الكلمة'].includes(raw)) {
    await playScramble(env, chatId);
    return true;
  }
  if (['الذاكره', 'الذاكرة', 'ذاكرة'].includes(raw)) {
    await startMemory(env, chatId);
    return true;
  }
  if (['فين الخاتم', 'الخاتم'].includes(raw)) {
    await ringStart(env, chatId, 0);
    return true;
  }
  return false;
}

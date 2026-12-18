// الألعاب: تخمين، سؤال وجواب، أسرع واحد، وصارحني.
// الحالة في الذاكرة عشان اللعبة ثواني مش أيام؛ لو الـisolate اتقفل اللعبة بتبتدي من جديد.
import { sendMessage, answerCallback, editMessage } from './tg.js';
import { escapeHtml, displayName, normalise, messageText } from './text.js';
import { addPoints, first, run } from './store.js';

export const games = new Map(); // chatId -> game

const WORDS = [
  ['مدرسه', 'بنتعلم فيها'],
  ['قهوه', 'بنشربها الصبح'],
  ['نيل', 'أطول نهر في مصر'],
  ['هرم', 'من عجايب الدنيا'],
  ['كتاب', 'بنقراه'],
  ['شمس', 'بتنور النهار'],
  ['قمر', 'بيبان بالليل'],
  ['بحر', 'مياه وملح'],
  ['عصفور', 'طاير صغير'],
  ['موبايل', 'في إيدك دلوقتي'],
  ['مدرسين', 'بيشرحوا'],
  ['امتحان', 'بنسهرله'],
  ['اجازه', 'بنرتاح فيها'],
  ['مستشفي', 'بنروحها لما نتعبن'],
  ['مطبخ', 'بنطبخ فيه'],
  ['تليفزيون', 'بنشوف عليه'],
  ['سياره', 'بتمشي على أربع عجلات'],
  ['طيارة', 'بتطير'],
  ['مفتاح', 'بيفتح الباب'],
  ['ساعه', 'بتقيس الوقت'],
];

const QUESTIONS = [
  { q: 'إيه أطول نهر في العالم؟', options: ['النيل', 'الأمازون', 'الفرات', 'الدون'], answer: 0 },
  { q: 'كم عدد أيام السنة الكبيسة؟', options: ['365', '366', '364', '367'], answer: 1 },
  { q: 'مين كتب «الأيام»؟', options: ['طه حسين', 'نجيب محفوظ', 'توفيق الحكيم', 'يوسف إدريس'], answer: 0 },
  { q: 'عاصمة مصر؟', options: ['الإسكندرية', 'القاهرة', 'أسوان', 'طنطا'], answer: 1 },
  { q: 'الماء بيتحول لبخار عند كام درجة؟', options: ['50', '75', '100', '150'], answer: 2 },
  { q: 'كم عدد أضلاع المثلث؟', options: ['2', '3', '4', '5'], answer: 1 },
  { q: 'أكبر كوكب في المجموعة الشمسية؟', options: ['المريخ', 'زحل', 'المشتري', 'الزهرة'], answer: 2 },
  { q: 'مين اللي اكتشف قانون الجذب؟', options: ['نيوتن', 'أينشتاين', 'جاليليو', 'أرخميدس'], answer: 0 },
  { q: 'إيه عاصمة السعودية؟', options: ['جدة', 'الرياض', 'الدمام', 'مكة'], answer: 1 },
  { q: 'كم عدد حروف اللغة العربية؟', options: ['26', '28', '30', '32'], answer: 1 },
  { q: 'الجهاز اللي بيضخ الدم في الجسم؟', options: ['الرئة', 'الكبد', 'القلب', 'الكلية'], answer: 2 },
  { q: 'إيه أسرع حيوان بري؟', options: ['الأسد', 'الفهد', 'الحصان', 'الغزال'], answer: 1 },
];

const FAST = ['مذاكره', 'امتحانات', 'هندسه', 'كيمياء', 'تاريخ', 'جغرافيا', 'فيزياء', 'احياء'];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function scramble(word) {
  const letters = [...word];
  for (let i = letters.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  const out = letters.join('');
  return out === word ? scramble(word) : out;
}

async function win(env, chatId, userId, amount, what) {
  await addPoints(env, chatId, userId, amount);
  games.delete(chatId);
  return sendMessage(env, chatId, `🏆 ${escapeHtml(what)} — ${amount} نقطة.`);
}

const OFF = 'الألعاب مقفولة في الجروب ده. الأدمن يفتحها من «الاعدادات».';

export async function startGuess(env, message, settings = null) {
  const chatId = message.chat.id;
  if (settings && !settings.games?.enabled) return sendMessage(env, chatId, OFF);
  if (games.has(chatId)) return sendMessage(env, chatId, 'فيه لعبة شغالة. خلصوها الأول.');
  const [word, hint] = pick(WORDS);
  games.set(chatId, { type: 'guess', answer: normalise(word), hint, startedBy: message.from.id, at: Date.now() });
  return sendMessage(env, chatId, `🔎 <b>تخمين</b>\n${hint}\nأول حرف: <b>${escapeHtml(word[0])}</b>\nاكتب الكلمة في الجروب.`);
}

export async function startFast(env, message, settings = null) {
  const chatId = message.chat.id;
  if (settings && !settings.games?.enabled) return sendMessage(env, chatId, OFF);
  if (games.has(chatId)) return sendMessage(env, chatId, 'فيه لعبة شغالة. خلصوها الأول.');
  const word = pick(FAST);
  games.set(chatId, { type: 'fast', answer: normalise(word), startedBy: message.from.id, at: Date.now() });
  return sendMessage(env, chatId, `⚡ <b>أسرع واحد</b>\nرتّب الحروف: <b>${escapeHtml(scramble(word))}</b>`);
}

export async function startQuiz(env, message, settings = null) {
  const chatId = message.chat.id;
  if (settings && !settings.games?.enabled) return sendMessage(env, chatId, OFF);
  if (games.has(chatId)) return sendMessage(env, chatId, 'فيه لعبة شغالة. خلصوها الأول.');
  const item = pick(QUESTIONS);
  const id = `${Date.now().toString(36)}`;
  games.set(chatId, { type: 'quiz', answer: item.answer, id, startedBy: message.from.id, at: Date.now() });
  return sendMessage(env, chatId, `❓ <b>سؤال</b>\n${escapeHtml(item.q)}`, {
    reply_markup: {
      inline_keyboard: [item.options.map((opt, i) => ({ text: opt, callback_data: `qz:${id}:${i}` }))],
    },
  });
}

/** A message in a group may be the answer to the running game. */
export async function handleGameMessage(env, message) {
  const chatId = message.chat.id;
  const game = games.get(chatId);
  if (!game || game.type === 'quiz') return false;
  if (message.from?.is_bot) return false;
  const text = normalise(messageText(message));
  if (!text) return false;
  if (text === game.answer) {
    await win(env, chatId, message.from.id, game.type === 'fast' ? 3 : 2, `${escapeHtml(displayName(message.from))} عرفها: ${escapeHtml(game.answer)}`);
    return true;
  }
  return false;
}

export async function handleGameCallback(env, cb) {
  const data = cb.data || '';
  if (!data.startsWith('qz:')) return false;
  const [, id, index] = data.split(':');
  const chatId = cb.message.chat.id;
  const game = games.get(chatId);
  if (!game || game.type !== 'quiz' || game.id !== id) {
    await answerCallback(env, cb.id, 'السؤال ده خلص');
    return true;
  }
  if (Number(index) !== game.answer) {
    await answerCallback(env, cb.id, 'غلط، جرّب تاني');
    return true;
  }
  await answerCallback(env, cb.id, 'صح ✅');
  await win(env, chatId, cb.from.id, 2, `${escapeHtml(displayName(cb.from))} جاوب صح`);
  return true;
}

// ---------------- صارحني ----------------

const pending = new Map(); // userId -> { targetId, chatId }

export async function startConfess(env, message, settings = null) {
  const chatId = message.chat.id;
  if (settings && !settings.whisper?.enabled) return sendMessage(env, chatId, 'صارحني مقفول في الجروب ده. الأدمن يفتحه من «الاعدادات».');
  const target = message.reply_to_message?.from;
  if (!target) return sendMessage(env, chatId, 'رد على رسالة الشخص اللي عايز تصارحه واكتب «صارحني».');
  if (target.id === message.from.id) return sendMessage(env, chatId, 'مش هتصارح نفسك 🙂');
  pending.set(message.from.id, { targetId: target.id, chatId });
  const dm = await sendMessage(
    env,
    message.from.id,
    `✍️ اكتب اللي عايز تقوله لـ ${escapeHtml(displayName(target))} هنا في الخاص، وهيوصلوه من غير اسمك.\n\n` +
      'ملاحظة: البوت بيقرا النص ده عشان يوصّله — الأعضاء التانيين مش شايفينه، بس هو مش سري عن البوت.',
  );
  if (!dm.ok) {
    pending.delete(message.from.id);
    return sendMessage(env, chatId, 'ابعتلي رسالة في الخاص الأول (اضغط Start)، وبعدها اكتب «صارحني» تاني.');
  }
  return sendMessage(env, chatId, `✍️ ${escapeHtml(displayName(message.from))} بيجهّز صراحة…`);
}

/** A DM from someone with a pending confession. */
export async function handleConfessionDm(env, message) {
  const entry = pending.get(message.from.id);
  if (!entry) return false;
  pending.delete(message.from.id);
  const body = messageText(message).trim();
  if (!body) return false;
  const sent = await sendMessage(env, entry.targetId, `💬 <b>صراحة مجهولة</b>\n${escapeHtml(body)}`);
  if (!sent.ok) {
    await sendMessage(env, message.from.id, 'معرفتش أوصلها، يمكن الشخص ده مفتحش البوت قبل كده.');
    return true;
  }
  await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
    entry.chatId,
    message.from.id,
    'confession',
    entry.targetId,
    new Date().toISOString(),
  ]);
  await sendMessage(env, message.from.id, 'وصلت من غير اسمك ✅');
  return true;
}

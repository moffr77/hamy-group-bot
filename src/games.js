// الألعاب: تخمين، سؤال وجواب، أسرع واحد، وصارحني.
// الحالة في الذاكرة عشان اللعبة ثواني مش أيام؛ لو الـisolate اتقفل اللعبة بتبتدي من جديد.
import { sendMessage, answerCallback, editMessage } from './tg.js';
import { escapeHtml, displayName, normalise, messageText } from './text.js';
import { addPoints, first, run } from './store.js';
import { G } from './voice.js';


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

// ---------------- صارحني (مجهول، وباتجاهين) ----------------

const CONFESS_TTL_MS = 24 * 60 * 60 * 1000;
const DAILY_CAP = 20; // أقصى عدد صراحات من عضو واحد في اليوم

const newId = () => `cf${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** بيفتح صراحة جديدة على العضو المردود عليه. */
export async function startConfess(env, message, settings = null) {
  const chatId = message.chat.id;
  if (settings && !settings.whisper?.enabled) return sendMessage(env, chatId, G.whisperOff());
  const target = message.reply_to_message?.from;
  if (!target) return sendMessage(env, chatId, G.confessNoReply());
  if (target.id === message.from.id) return sendMessage(env, chatId, G.confessSelf());

  // سقف يومي لكل عضو
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const used = await first(env, 'SELECT COUNT(*) AS n FROM confessions WHERE from_id = ? AND body != ? AND created_at > ?', [message.from.id, '', since]);
  if ((used?.n || 0) >= DAILY_CAP) {
    return sendMessage(env, chatId, `وصلت حد ${DAILY_CAP} صراحة في اليوم. جرّب تاني بكره.`);
  }

  const id = newId();
  await run(
    env,
    'INSERT INTO confessions (id, chat_id, from_id, to_id, body, awaiting, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
    [id, chatId, message.from.id, target.id, '', new Date().toISOString()],
  );
  const dm = await sendMessage(env, message.from.id, G.confessStart(escapeHtml(displayName(target))));
  if (!dm.ok) {
    await run(env, 'DELETE FROM confessions WHERE id = ?', [id]);
    return sendMessage(env, chatId, G.whisperDmFirst());
  }
  // من غير اسم: اللي بيصارح ميبانش في الجروب
  return sendMessage(env, chatId, '✍️ حد في الجروب بيجهّز كلام… استنوا شوية.');
}

/** زرار «رد مجهول»: بيفتح سطر جديد مستني نص من صاحب الزرار. */
export async function confessReplyStart(env, cb, id) {
  const row = await first(env, 'SELECT * FROM confessions WHERE id = ?', [id]);
  if (!row || cb.from.id !== row.to_id) {
    await answerCallback(env, cb.id, 'الصراحة دي مش بتاعتك.');
    return { ok: true };
  }
  const replyId = newId();
  await run(
    env,
    'INSERT INTO confessions (id, chat_id, from_id, to_id, body, awaiting, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
    [replyId, row.chat_id, row.to_id, row.from_id, '', new Date().toISOString()],
  );
  const dm = await sendMessage(env, cb.from.id, '✍️ اكتب ردك دلوقتي في رسالة واحدة، وأنا هوصله من غير اسمك.');
  if (!dm.ok) {
    await run(env, 'DELETE FROM confessions WHERE id = ?', [replyId]);
    await answerCallback(env, cb.id, G.whisperDmFirst(), { show_alert: true });
    return { ok: true };
  }
  await answerCallback(env, cb.id, 'اكتب ردك في الخاص ✍️');
  return { ok: true };
}

/** رسالة في الخاص: لو صاحبها مستني يكتب صراحة، بنوصّلها مجهولة وبنخلي الطرف التاني يقدر يرد. */
export async function handleConfessionDm(env, message) {
  const body = messageText(message).trim();
  if (!body) return false;
  const since = new Date(Date.now() - CONFESS_TTL_MS).toISOString();
  const row = await first(
    env,
    'SELECT * FROM confessions WHERE from_id = ? AND awaiting = 1 AND created_at > ? ORDER BY created_at DESC LIMIT 1',
    [message.from.id, since],
  );
  if (!row) return false;

  const claimed = await run(env, 'UPDATE confessions SET body = ?, awaiting = 0 WHERE id = ? AND awaiting = 1', [body.slice(0, 1000), row.id]);
  if (!claimed?.meta || claimed.meta.changes !== 1) return true;

  const sent = await sendMessage(env, row.to_id, `💬 <b>صراحة مجهولة</b>\n${escapeHtml(body.slice(0, 1000))}`, {
    reply_markup: { inline_keyboard: [[{ text: '↩️ رد مجهول', callback_data: `cf:${row.id}` }]] },
  });
  if (!sent.ok) {
    await sendMessage(env, message.from.id, G.confessFailed());
    return true;
  }
  await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
    row.chat_id, message.from.id, 'confession', row.to_id, new Date().toISOString(),
  ]);
  await run(env, 'UPDATE confessions SET message_id = ? WHERE id = ?', [sent.result?.message_id || null, row.id]);
  await sendMessage(env, message.from.id, G.confessSent());
  return true;
}

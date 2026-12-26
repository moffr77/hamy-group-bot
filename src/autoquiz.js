// سؤال تلقائي كل ١٠ دقايق + سؤال بالطلب — نفس المسار الاتنين.
import { sendMessage, answerCallback } from './tg.js';
import { addPoints } from './store.js';
import { all, getSettings, saveSettings } from './store.js';
import { RIDDLES } from './humor-bank.js';

const AR = ['أ', 'ب', 'ج', 'د'];

/** بيختار فزورة ويجهّز الاختيارات — الاختيار الصح متخزّن في callback_data نفسه. */
export function pickQuestion(seed = Math.floor(Math.random() * 1e9)) {
  const pool = (RIDDLES || [])
    .map((r) => (Array.isArray(r) ? { q: r[0], a: r[1] } : r))
    .filter((r) => r && r.q && r.a);
  if (!pool.length) return null;
  const r = pool[seed % pool.length];
  const options = [r.a];
  let i = 1;
  while (options.length < 4 && i < pool.length * 3) {
    const other = pool[(seed + i * 7) % pool.length].a;
    if (other && !options.includes(other)) options.push(other);
    i += 1;
  }
  // ترتيب ثابت مش عشوائي كل مرة: بنلف حسب الـseed
  const shift = seed % options.length;
  const rotated = options.slice(shift).concat(options.slice(0, shift));
  const correct = rotated.indexOf(r.a);
  return { q: r.q, options: rotated, correct };
}

/** كارت السؤال — بيتستخدم في السؤال التلقائي وفي أمر «سؤال». */
export function questionCard(question, { auto = false } = {}) {
  const buttons = question.options.map((opt, idx) => [
    { text: `${AR[idx] || idx + 1}) ${opt}`, callback_data: `aq:${idx}:${question.correct}` },
  ]);
  return {
    text: `${auto ? '🧠 <b>سؤال الوقت</b>\n' : '🧠 <b>سؤال</b>\n'}${question.q}\n\nاختار من تحت 👇`,
    reply_markup: { inline_keyboard: buttons },
  };
}

export async function postQuestion(env, chatId, { auto = false } = {}) {
  const q = pickQuestion();
  if (!q) return null;
  const card = questionCard(q, { auto });
  const res = await sendMessage(env, chatId, card.text, { reply_markup: card.reply_markup });
  return res;
}

/** ضغطة الزرار: بنقارن بالاختيار الصح اللي جوه الـcallback. */
/** ضغطة الزرار: حكم صريح كرسالة في الشات + نقط لو صح (التوست لوحده كان بيضيع). */
export async function answerQuestion(env, cb, chosen, correct) {
  const chatId = cb.message?.chat?.id;
  const pick = Number(chosen);
  const right = Number(correct);
  const ok = pick === right;
  const name = String(cb.from?.first_name || 'يا صاحبي');
  const question = String(cb.message?.text || '').split('\n').filter(Boolean).slice(1, -1).join(' ') || '';
  const letters = ['أ', 'ب', 'ج', 'د'];
  if (ok && chatId) await addPoints(env, chatId, cb.from.id, 5, cb.from.first_name).catch(() => {});
  await answerCallback(env, cb.id, ok ? 'إجابتك صح ✅' : 'إجابتك غلط ❌', { show_alert: false });
  if (!chatId) return { ok: true, correct: ok };
  const body = ok
    ? `✅ <b>إجابتك صح</b> · ${name}\n${question ? `<b>${question}</b>\n` : ''}الإجابة الصح: <b>${letters[right] || right + 1}</b>\n🪙 <b>5 نقط</b>`
    : `❌ <b>إجابتك غلط</b> · ${name}\n${question ? `<b>${question}</b>\n` : ''}الإجابة الصح: <b>${letters[right] || right + 1}</b>\n🪙 مفيش نقط المرة دي`;
  await sendMessage(env, chatId, body, { reply_markup: { inline_keyboard: [[{ text: '🧠 سؤال تاني', callback_data: 'g:quiz' }]] } });
  return { ok: true, correct: ok };
}

/** السؤال التلقائي: جروب نشط + الإعداد مفتوح. */
export async function runAutoQuiz(env) {
  const groups = await all(env, 'SELECT chat_id FROM groups WHERE active = 1 LIMIT 20');
  let sent = 0;
  for (const g of groups) {
    const settings = await getSettings(env, g.chat_id);
    if (settings?.autoQuiz?.enabled === false) continue;
    const res = await postQuestion(env, g.chat_id, { auto: true }).catch(() => null);
    if (res?.ok) sent += 1;
  }
  return sent;
}

/** تشغيل/قفل السؤال التلقائي في جروب. */
export async function toggleAutoQuiz(env, chatId) {
  const settings = await getSettings(env, chatId);
  const on = settings?.autoQuiz?.enabled !== false;
  settings.autoQuiz = { enabled: !on };
  await saveSettings(env, chatId, settings);
  return !on;
}

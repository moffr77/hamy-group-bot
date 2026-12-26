// سؤال تلقائي كل ١٠ دقايق + سؤال بالطلب — نفس المسار الاتنين.
import { sendMessage, answerCallback, editMessage } from './tg.js';
import { addPoints } from './store.js';
import { all, first, getSettings, saveSettings, run } from './store.js';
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

/** بيقفل كارت اللعبة القديم (يشيل زرايره) — لعبتين مفتوحين في نفس الوقت بيلخبطوا. */
export async function closeOldCard(env, chatId) {
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`card:${chatId}`]).catch(() => null);
  if (!row?.value) return;
  try {
    const old = JSON.parse(row.value);
    if (old?.msgId) {
      await editMessage(env, chatId, old.msgId, `${old.text || ''}\n\n<i>— اتقفل، فيه لعبة جديدة —</i>`, {
        reply_markup: { inline_keyboard: [] },
      }).catch(() => {});
      // بنسجل الكارت المقفول عشان أي ضغطة عليه بعد كده متديش نقط.
      const key = `closed:${chatId}`;
      const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
      let ids = [];
      try { ids = row?.value ? JSON.parse(row.value) : []; } catch { ids = []; }
      ids.push(Number(old.msgId));
      await run(env, "INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        [key, JSON.stringify(ids.slice(-10)), new Date().toISOString()]).catch(() => {});
    }
  } catch { /* كارت قديم بايظ: مش مشكلة */ }
  await run(env, 'DELETE FROM state WHERE key = ?', [`card:${chatId}`]).catch(() => {});
}

/** بيسجل الكارت الشغال عشان نعرف نقفله ونمنع النقط من كارت قديم. */
export async function rememberCard(env, chatId, msgId, text, extra = {}) {
  await run(
    env,
    "INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    [`card:${chatId}`, JSON.stringify({ msgId, text, ...extra }), new Date().toISOString()],
  ).catch(() => {});
}

export async function postQuestion(env, chatId, { auto = false } = {}) {
  const q = pickQuestion();
  if (!q) return null;
  await closeOldCard(env, chatId);
  const card = questionCard(q, { auto });
  const res = await sendMessage(env, chatId, card.text, { reply_markup: card.reply_markup });
  await rememberCard(env, chatId, res?.result?.message_id, card.text, { q: q.q, options: q.options, correct: q.correct, kind: 'aq' });
  return res;
}

/** ضغطة الزرار: بنقارن بالاختيار الصح اللي جوه الـcallback. */
/** ضغطة الزرار: حكم صريح كرسالة في الشات + نقط لو صح (التوست لوحده كان بيضيع). */
export async function answerQuestion(env, cb, chosen, correct) {
  const chatId = cb.message?.chat?.id;
  const pick = Number(chosen);
  const right = Number(correct);
  const ok = pick === right;
  const name = String(cb.from?.first_name || 'يا صاحبي').split(' ')[0];
  const letters = ['أ', 'ب', 'ج', 'د'];

  // الكارت القديم (اللي اتقفل لما نزل كارت جديد): مفيش نقط ولا حكم.
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`card:${chatId}`]).catch(() => null);
  let saved = null;
  try { saved = row?.value ? JSON.parse(row.value) : null; } catch { saved = null; }
  const closedRow = await first(env, 'SELECT value FROM state WHERE key = ?', [`closed:${chatId}`]).catch(() => null);
  let closed = [];
  try { closed = closedRow?.value ? JSON.parse(closedRow.value) : []; } catch { closed = []; }
  const stale = closed.includes(Number(cb.message?.message_id));
  if (stale) {
    await answerCallback(env, cb.id, 'السؤال ده اتقفل — فيه سؤال جديد فوق 👆', { show_alert: true });
    return { ok: true, correct: false, stale: true };
  }

  const correctText = saved?.options?.[right] || '';
  const answerLine = correctText ? `<b>${letters[right] || right + 1}) ${correctText}</b>` : `<b>${letters[right] || right + 1}</b>`;
  if (ok && chatId) await addPoints(env, chatId, cb.from.id, 5, cb.from.first_name).catch(() => {});
  await answerCallback(env, cb.id, ok ? 'إجابتك صح ✅' : 'إجابتك غلط ❌', { show_alert: false });
  if (!chatId) return { ok: true, correct: ok };
  const question = saved?.q || '';
  const body = ok
    ? `✅ <b>إجابتك صح</b> · ${name}\n${question ? `<b>${question}</b>\n` : ''}الإجابة الصح: ${answerLine}\n🪙 <b>5 نقط</b>`
    : `❌ <b>إجابتك غلط</b> · ${name}\n${question ? `<b>${question}</b>\n` : ''}الإجابة الصح: ${answerLine}\n🪙 مفيش نقط المرة دي`;
  const res = await sendMessage(env, chatId, body, { reply_markup: { inline_keyboard: [[{ text: '🧠 سؤال تاني', callback_data: 'g:quiz' }]] } });
  await rememberCard(env, chatId, res?.result?.message_id, body, { kind: 'verdict' });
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

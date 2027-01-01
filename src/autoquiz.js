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
  // مؤقت ٦٠ ثانية في الخاص والجروب. في الجروب أول إجابة صح بتقفل السؤال فورًا،
  // والمؤقت بيفضل له لزوم: بيقفل السؤال لو محدش جاوب صح.
  const isPrivate = Number(chatId) > 0;
  await rememberCard(env, chatId, res?.result?.message_id, card.text, {
    q: q.q, options: q.options, correct: q.correct, kind: 'aq',
    expiresAt: Date.now() + 60 * 1000,
  });
  return res;
}

/** ضغطة الزرار: بنقارن بالاختيار الصح اللي جوه الـcallback. */
/** ضغطة الزرار: حكم صريح كرسالة في الشات + نقط لو صح (التوست لوحده كان بيضيع). */
/** بيقفل الأسئلة اللي وقتها خلص من غير إجابة صح، ويكتب الإجابة الصح. */
export async function closeExpiredCards(env, now = Date.now()) {
  const rows = await all(env, "SELECT key, value FROM state WHERE key >= 'card:' AND key < 'card;'").catch(() => []);
  let closedCount = 0;
  for (const row of rows) {
    let card = null;
    try { card = JSON.parse(row.value); } catch { continue; }
    if (!card || card.kind !== 'aq' || card.answeredBy || !card.expiresAt) continue;
    if (now < Number(card.expiresAt)) continue;
    const chatId = row.key.slice(5);
    const letters = ['أ', 'ب', 'ج', 'د'];
    const right = Number(card.correct);
    const text = card.options?.[right] || '';
    const answerLine = text ? `<b>${letters[right] || right + 1}) ${text}</b>` : `<b>${letters[right] || right + 1}</b>`;
    const wrong = Number(card.wrong || 0);
    const head = wrong
      ? `⏱ <b>الوقت خلص</b> — محدش جاوب صح (${wrong} إجابة غلط)`
      : '⏱ <b>الوقت خلص</b> — محدش جاوب';
    await sendMessage(env, chatId, `${head}\n${card.q ? `<b>${card.q}</b>\n` : ''}الإجابة الصح: ${answerLine}`).catch(() => {});
    if (card.msgId) {
      await editMessage(env, chatId, card.msgId, `${card.text || card.q}\n\n<i>— الوقت خلص —</i>`, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
    }
    card.answeredBy = -1; // مقفول من غير إجابة
    card.answeredByName = 'الوقت';
    await run(env, 'UPDATE state SET value = ?, updated_at = ? WHERE key = ?', [JSON.stringify(card), new Date().toISOString(), row.key]).catch(() => {});
    closedCount += 1;
  }
  return closedCount;
}

export async function answerQuestion(env, cb, chosen, correct) {
  const chatId = cb.message?.chat?.id;
  const isPrivate = cb.message?.chat?.type === 'private' || Number(chatId) > 0;
  const pick = Number(chosen);
  const right = Number(correct);
  const ok = pick === right;
  const name = String(cb.from?.first_name || 'يا صاحبي').split(' ')[0];
  const letters = ['أ', 'ب', 'ج', 'د'];

  // استعلام واحد للاتنين (الكارت والمقفولين) بدل رحلتين لـD1.
  const stateRows = await all(env, 'SELECT key, value FROM state WHERE key IN (?, ?)', [`card:${chatId}`, `closed:${chatId}`]).catch(() => []);
  const stateMap = new Map((stateRows || []).map((r) => [String(r.key), r.value]));
  let saved = null;
  try { saved = stateMap.get(`card:${chatId}`) ? JSON.parse(stateMap.get(`card:${chatId}`)) : null; } catch { saved = null; }
  let closed = [];
  try { closed = stateMap.get(`closed:${chatId}`) ? JSON.parse(stateMap.get(`closed:${chatId}`)) : []; } catch { closed = []; }

  if (closed.includes(Number(cb.message?.message_id))) {
    await answerCallback(env, cb.id, 'السؤال ده اتقفل — فيه سؤال جديد فوق 👆', { show_alert: true });
    return { ok: true, correct: false, stale: true };
  }
  // الجروب: أول واحد يجيب صح بيقفل السؤال. اللي بعده بياخد «خلص».
  if (saved?.answeredBy) {
    await answerCallback(env, cb.id, `السؤال خلص — ${saved.answeredByName || 'حد'} جاوب صح`, { show_alert: true });
    return { ok: true, correct: false, taken: true };
  }
  // الخاص: مؤقت ٦٠ ثانية.
  if (saved?.expiresAt && Date.now() > Number(saved.expiresAt)) {
    await answerCallback(env, cb.id, 'الوقت خلص ⏱ السؤال ده اتقفل بعد ٦٠ ثانية', { show_alert: true });
    return { ok: true, correct: false, expired: true };
  }

  const correctText = saved?.options?.[right] || '';
  const answerLine = correctText ? `<b>${letters[right] || right + 1}) ${correctText}</b>` : `<b>${letters[right] || right + 1}</b>`;
  const question = saved?.q || '';

  if (!ok) {
    // إجابة غلط مابتقفلش السؤال — اللي بعده لسه بيحاول، وبنعدّها عشان
    // رسالة «محدش جاوب صح» تبقى دقيقة.
    if (saved) {
      saved.wrong = Number(saved.wrong || 0) + 1;
      await run(env, 'UPDATE state SET value = ?, updated_at = ? WHERE key = ?', [JSON.stringify(saved), new Date().toISOString(), `card:${chatId}`]).catch(() => {});
    }
    await answerCallback(env, cb.id, 'إجابتك غلط ❌ جرّب تاني', { show_alert: false });
    if (chatId) {
      const body = `❌ <b>إجابتك غلط</b> · ${name}\n${question ? `<b>${question}</b>\n` : ''}السؤال لسه مفتوح — جرّب تاني.`;
      await sendMessage(env, chatId, body);
    }
    return { ok: true, correct: false };
  }

  // إجابة صح: نقاط + قفل السؤال فورًا.
  if (chatId) await addPoints(env, chatId, cb.from.id, 5, cb.from.first_name).catch(() => {});
  await answerCallback(env, cb.id, 'إجابتك صح ✅ 5 نقط', { show_alert: false });
  if (!chatId) return { ok: true, correct: true };
  const body = `✅ <b>إجابتك صح</b> · ${name}\n${question ? `<b>${question}</b>\n` : ''}الإجابة الصح: ${answerLine}\n🪙 <b>5 نقط</b>`;
  const res = await sendMessage(env, chatId, body, { reply_markup: { inline_keyboard: [[{ text: '🧠 سؤال تاني', callback_data: 'g:quiz' }]] } });
  await rememberCard(env, chatId, res?.result?.message_id, body, { kind: 'verdict', answeredBy: cb.from.id, answeredByName: name });
  // الكارت الأصلي بيتقفل: زرايره بتتشال عشان محدش ياخد نقط تاني.
  if (saved?.msgId && cb.message?.message_id) {
    await editMessage(env, chatId, cb.message.message_id, `${cb.message.text || question}\n\n<i>— اتقفل: ${name} جاوب صح —</i>`, {
      reply_markup: { inline_keyboard: [] },
    }).catch(() => {});
  }
  return { ok: true, correct: true };
}

/** السؤال التلقائي: جروب نشط + الإعداد مفتوح. */
export async function runAutoQuiz(env) {
  // حارس ضد التكرار: لو سؤال نزل خلال آخر ٩ دقايق، مفيش سؤال جديد.
  // 2027-01-01 · الحجز بقى **ذرّي**: القراءة والكتابة في جملة واحدة، عشان استدعاءين
  // في نفس اللحظة (زى البلوك المكرر في الكرون) ميعملوش سؤالين في الجروب.
  // meta.changes = 0 يعني حد تاني حجز الدورة دي، فنسكت.
  const claim = await run(
    env,
    "INSERT INTO config (key, value) VALUES ('autoquiz:last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value " +
      'WHERE julianday(config.value) IS NULL OR julianday(excluded.value) - julianday(config.value) >= 0.00625',
    [new Date().toISOString()],
  ).catch(() => null);
  if (claim && claim.meta && claim.meta.changes === 0) return 0;
  if (!claim) return 0;
  // 2027-01-01 · قراءة واحدة بدل قراءة لكل جروب: الإعدادات جاية مع نفس الاستعلام،
  // والجروب الساكن (مفيش رسالة في آخر ساعة) بيتخطى — كان بيدفع قراءة كل ١٠ دقايق على الفاضي.
  const idleCutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const groups = await all(
    env,
    'SELECT g.chat_id AS chat_id, s.json AS json FROM groups g ' +
      'LEFT JOIN settings s ON s.chat_id = g.chat_id ' +
      'WHERE g.active = 1 ' +
      'AND EXISTS (SELECT 1 FROM msg_log m WHERE m.chat_id = g.chat_id AND m.at >= ?) LIMIT 20',
    [idleCutoff],
  );
  let sent = 0;
  for (const g of groups) {
    let settings = null;
    try { settings = g.json ? JSON.parse(g.json) : null; } catch { settings = null; }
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

/**
 * هل الرسالة دي إجابة على سؤال شغال؟ بنستخدمها عشان إجابة الكويز تتعفى من
 * عدّاد التكرار — ٣ طلبة بيجاوبوا ورا بعض مش سبام.
 * بتتنادى بس لما العدّاد يوصل للحد، فمفيش قراءة زيادة في المسار العادي.
 */
export async function isQuizAnswer(env, chatId, text) {
  const clean = String(text || '').trim();
  if (!clean || clean.length > 60) return false;
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`card:${chatId}`]).catch(() => null);
  if (!row?.value) return false;
  let card = null;
  try { card = JSON.parse(row.value); } catch { return false; }
  if (!card || card.answeredBy) return false;
  if (card.expiresAt && Date.now() > Number(card.expiresAt)) return false;
  const letters = ['أ', 'ا', 'ب', 'ج', 'د'];
  if (letters.includes(clean)) return true;
  const options = Array.isArray(card.options) ? card.options : [];
  return options.some((o) => String(o || '').trim() === clean);
}

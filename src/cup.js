// كاس الجروبات الليلي: نفس الأسئلة لكل الجروبات في نفس الليلة، وترتيب بين الجروبات.
//
// الأساس من بوت «دارك»، وبزيادة: الأسئلة بتتولد من بنك البوت نفسه (٨٧٠٠ سؤال)
// ببصمة اليوم، فكل الجروبات بتشوف نفس الأسئلة من غير ما نخزن حاجة لكل جروب.
import { sendMessage, editMessage, answerCallback, sendPoll } from './tg.js';
import { all, first, run, getSettings, addPoints } from './store.js';
import { BANK } from './bank.js';
import { displayName, escapeHtml, mention } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';

const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);
const w = (env, sql, p = []) => run(env, sql, p).catch(() => null);
const iso = () => new Date().toISOString();

const DAY_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
});
const HOUR_FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false });

export const dayKey = (date = new Date()) => DAY_FMT.format(date);
export const cairoHour = (date = new Date()) => Number(HOUR_FMT.format(date));

export const CUP_HOUR = 21; // ٩ بالليل بتوقيت القاهرة
export const CUP_QUESTIONS = 5;

function seedOf(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000);
}

/** أسئلة الليلة: ثابتة لكل الجروبات، وبتتغير كل يوم. */
export function questionsOf(day) {
  const seed = seedOf(day);
  const picked = [];
  const used = new Set();
  // مولد شبه عشوائي بسيط ببصمة اليوم — نفس النتيجة في كل الأيزوليتس.
  let x = (seed * 2654435761) % 4294967296;
  for (let i = 0; i < CUP_QUESTIONS * 8 && picked.length < CUP_QUESTIONS; i += 1) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const index = x % BANK.length;
    if (used.has(index)) continue;
    const question = BANK[index];
    if (!question || !Array.isArray(question.options) || question.options.length !== 4) continue;
    used.add(index);
    picked.push({ ...question, bankIndex: index });
  }
  return picked;
}

// ---------------- دورة الجروب ----------------

async function roundOf(env, chatId, day) {
  return one(env, 'SELECT step, message_id, started_at FROM cup_rounds WHERE day = ? AND chat_id = ?', [day, String(chatId)]);
}

function questionCard(question, step, total, intro = null) {
  const head = intro
    ? `🏆 <b>كاس الجروبات الليلي بدأ</b>\n${intro}\n${RULE}\n<b>سؤال ${ar(step + 1)} من ${ar(total)}</b>`
    : `🏆 <b>كاس الجروبات الليلي</b> — سؤال ${ar(step + 1)} من ${ar(total)}`;
  return [
    head,
    RULE,
    escapeHtml(question.q),
    RULE,
    'اضغط الإجابة الصح — أسرع إجابة صح بتفرق في ترتيب جروبك.',
  ].join('\n');
}

function optionKeyboard(step, options) {
  const labels = ['أ', 'ب', 'ج', 'د'];
  return {
    inline_keyboard: options.map((text, i) => [{ text: `${labels[i]}) ${String(text).slice(0, 40)}`, callback_data: `cup:${step}:${i}` }]),
  };
}

async function postQuestion(env, chatId, day, step, intro = null) {
  const questions = questionsOf(day);
  const question = questions[step];
  if (!question) return null;
  const sent = await sendMessage(env, chatId, questionCard(question, step, questions.length, intro), {
    reply_markup: optionKeyboard(step, question.options),
  });
  if (!sent?.ok) return null;
  await w(env, 'INSERT OR REPLACE INTO cup_rounds (day, chat_id, step, message_id, started_at) VALUES (?, ?, ?, ?, ?)', [
    day, String(chatId), step, sent.result.message_id, iso(),
  ]);
  return sent.result.message_id;
}

export async function startCup(env, chatId, { day = dayKey() } = {}) {
  const existing = await roundOf(env, chatId, day);
  if (existing) return false;
  await w(env, 'INSERT OR IGNORE INTO cup_scores (day, chat_id, score, players, at) VALUES (?, ?, 0, 0, ?)', [day, String(chatId), iso()]);
  // كارت واحد: الترحيب والقواعد فوق أول سؤال — رسالتين لبداية واحدة كانت زحمة.
  await postQuestion(env, chatId, day, 0, `${ar(CUP_QUESTIONS)} أسئلة، نفسها في كل الجروبات النهاردة · كل إجابة صح = نقطة لجروبك.`);
  return true;
}

async function groupTitle(env, chatId) {
  const row = await one(env, 'SELECT title FROM groups WHERE chat_id = ?', [chatId]);
  return row?.title || String(chatId);
}

export async function standings(env, day = dayKey(), limit = 10) {
  // 2026-12-29 · استعلام واحد بدل ١ + N: اسم الجروب بييجي مع الترتيب في نفس الاستعلام.
  const rows = await q(
    env,
    `SELECT c.chat_id, c.score, c.players, g.title
       FROM cup_scores c
       LEFT JOIN groups g ON CAST(g.chat_id AS TEXT) = CAST(c.chat_id AS TEXT)
      WHERE c.day = ?
      ORDER BY c.score DESC, c.players DESC
      LIMIT ?`,
    [day, limit],
  );
  return rows.map((row) => ({
    chatId: row.chat_id,
    score: Number(row.score) || 0,
    players: Number(row.players) || 0,
    title: row.title || String(row.chat_id),
  }));
}

async function finishCup(env, chatId, day) {
  const round = await roundOf(env, chatId, day);
  if (!round) return false;
  const score = await one(env, 'SELECT score, players FROM cup_scores WHERE day = ? AND chat_id = ?', [day, String(chatId)]);
  const table = await standings(env, day, 10);
  const myRank = table.findIndex((t) => String(t.chatId) === String(chatId)) + 1;
  const lines = [
    '🏁 <b>خلص كاس الليلة</b>',
    RULE,
    `نقط جروبكم: <b>${ar(Number(score?.score) || 0)}</b> من ${ar(CUP_QUESTIONS)} · ${ar(Number(score?.players) || 0)} لاعب`,
  ];
  if (myRank > 0) lines.push(`ترتيبكم بين الجروبات: #${ar(myRank)}`);
  if (table.length > 1) {
    lines.push(RULE, '<b>ترتيب الجروبات</b>');
    for (let i = 0; i < Math.min(5, table.length); i += 1) {
      lines.push(`${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${ar(i + 1)}.`} ${escapeHtml(table[i].title)} — ${ar(table[i].score)}`);
    }
  }
  lines.push(RULE, 'بكرة أسئلة جديدة 🌙');
  await w(env, 'DELETE FROM cup_rounds WHERE day = ? AND chat_id = ?', [day, String(chatId)]);
  await sendMessage(env, chatId, lines.join('\n')).catch(() => {});
  return true;
}

/** ضغطة على إجابة. بيرجّع { ok, correct } أو false لو الضغطة مش للكاس. */
export async function cupAnswer(env, cq) {
  const data = String(cq.data || '');
  const m = data.match(/^cup:(\d+):(\d)$/);
  if (!m) return false;
  const step = Number(m[1]);
  const option = Number(m[2]);
  const chatId = cq.message?.chat?.id;
  const day = dayKey();
  const round = await roundOf(env, chatId, day);
  if (!round) {
    await answerCallback(env, cq.id, 'الكاس خلص — استنى الليلة الجاية');
    return true;
  }
  if (Number(round.step) !== step) {
    await answerCallback(env, cq.id, 'السؤال ده عدّى');
    return true;
  }
  const already = await one(env, 'SELECT correct FROM cup_answers WHERE day = ? AND chat_id = ? AND step = ? AND user_id = ?', [
    day, String(chatId), step, cq.from.id,
  ]);
  if (already) {
    await answerCallback(env, cq.id, 'جاوبت السؤال ده خلاص');
    return true;
  }

  const questions = questionsOf(day);
  const question = questions[step];
  const correct = option === Number(question.answer);
  await w(env, 'INSERT OR REPLACE INTO cup_answers (day, chat_id, step, user_id, correct, at) VALUES (?, ?, ?, ?, ?, ?)', [
    day, String(chatId), step, cq.from.id, correct ? 1 : 0, iso(),
  ]);
  await w(env, 'UPDATE cup_scores SET players = players + 1 WHERE day = ? AND chat_id = ?', [day, String(chatId)]);
  if (correct) {
    await w(env, 'UPDATE cup_scores SET score = score + 1 WHERE day = ? AND chat_id = ?', [day, String(chatId)]);
    await addPoints(env, chatId, cq.from.id, 2).catch(() => {});
  }
  // 2026-12-29 · التوست بيقول النتيجة كاملة مش كلمة واحدة.
  await answerCallback(env, cq.id, correct ? '✅ صح! +٢ نقط لجروبك' : '❌ غلط — السؤال لسه مفتوح لباقي الجروب');

  // غلط: السؤال بيفضل مفتوح لباقي الجروب (العضو نفسه مبيجاوبش تاني).
  // لو ٨ غلط، بنكشف الصح ونكمّل عشان السؤال ما يعلّقش الجروب.
  if (!correct) {
    const wrongs = await one(env, 'SELECT COUNT(*) AS n FROM cup_answers WHERE day = ? AND chat_id = ? AND step = ? AND correct = 0', [
      day, String(chatId), step,
    ]);
    if ((Number(wrongs?.n) || 0) < 8) return true;
  }

  // صح (أو السؤال استنفد المحاولات): نقفله ونفتح اللي بعده
  if (round.message_id) {
    await editMessage(
      env,
      chatId,
      round.message_id,
      `${questionCard(question, step, questions.length)}\n${RULE}\n${correct ? '✅' : '❌'} ${escapeHtml(displayName(cq.from))} جاوب${correct ? ' صح' : ' غلط'} — الصح: <b>${escapeHtml(question.options[Number(question.answer)])}</b>`,
    ).catch(() => {});
  }
  const next = step + 1;
  if (next >= questions.length) {
    // finishCup هي اللي بتقفل الدورة — مسحها قبلها كان بيخليها ترجع من غير ما تنفّذ.
    await finishCup(env, chatId, day);
  } else {
    await postQuestion(env, chatId, day, next);
  }
  return true;
}

// ---------------- الكرون ----------------

export async function cupTick(env) {
  const hour = cairoHour();
  if (hour !== CUP_HOUR) return false;
  const day = dayKey();
  const groups = await q(env, 'SELECT chat_id FROM groups WHERE active = 1 LIMIT 200');
  for (const row of groups) {
    const chatId = row.chat_id;
    const settings = await getSettings(env, chatId).catch(() => null);
    if (!settings?.games?.enabled) continue;
    const alive = await one(env, 'SELECT 1 AS n FROM msg_log WHERE chat_id = ? AND at >= ? LIMIT 1', [
      String(chatId), new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
    ]);
    if (!alive) continue;
    const done = await one(env, "SELECT value FROM config WHERE key = ?", [`cup:done:${chatId}:${day}`]);
    if (done) continue;
    await startCup(env, chatId, { day }).catch(() => {});
    await w(env, 'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [`cup:done:${chatId}:${day}`, iso()]);
  }
  return true;
}

// ---------------- الأوامر ----------------

export async function handleCupCommand(env, message, ctx) {
  const raw = String(ctx?.raw || '').trim();
  const chatId = message.chat.id;

  // «دخّل جروبنا» — تسجيل ودّي للمشرف. الكاس بيبدأ لوحده ٩ بالليل زي ما هو.
  if (['دخل جروبنا', 'دخّل جروبنا', 'دخل جروبنا في الكاس', 'سجل جروبنا'].includes(raw)) {
    if (!ctx?.admin) return sendMessage(env, chatId, 'التسجيل للمشرفين — أو استنى الكاس يبدأ لوحده ٩ بالليل.');
    const day = dayKey();
    await w(env, 'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [`cup:in:${chatId}`, iso()]);
    const row = await one(env, 'SELECT score, players FROM cup_scores WHERE day = ? AND chat_id = ?', [day, String(chatId)]);
    return sendMessage(
      env,
      chatId,
      `✅ <b>جروبك داخل الكاس</b>\n${RULE}\nكل ليلة ${ar(CUP_HOUR)} بالليل نفس الأسئلة في كل الجروبات، والجروب اللي يجاوب صح أكتر وأسرع ياخد الكاس.\n${row ? `جروبكم دلوقتي: ${ar(Number(row.score) || 0)} نقطة · ${ar(Number(row.players) || 0)} لاعب` : '<i>أول سؤال هينزل لوحده الليلة.</i>'}`,
    );
  }

  if (!['كاس الجروبات', 'كاس', 'الكاس', 'كاس الليلة'].includes(raw)) return false;
  const settings = await getSettings(env, chatId);
  if (!settings.games?.enabled) return false;

  if (raw === 'كاس' || raw === 'كاس الليلة') {
    if (!ctx?.admin) return sendMessage(env, chatId, 'بدء الكاس للمشرفين — أو استنى ٩ بالليل وبيبدأ لوحده.');
    const started = await startCup(env, chatId);
    if (!started) return sendMessage(env, chatId, 'كاس النهاردة بدأ خلاص — كمّلوه.');
    return true;
  }

  const day = dayKey();
  const table = await standings(env, day, 10);
  const mine = await one(env, 'SELECT score, players FROM cup_scores WHERE day = ? AND chat_id = ?', [day, String(chatId)]);
  const lines = ['🏆 <b>كاس الجروبات الليلي</b>', `<i>أسئلة الليلة ${ar(CUP_QUESTIONS)} — تبدأ ${ar(CUP_HOUR)} بالليل</i>`, RULE];
  if (mine) lines.push(`جروبكم: ${ar(Number(mine.score) || 0)} نقطة · ${ar(Number(mine.players) || 0)} لاعب`);
  if (table.length) {
    lines.push(`<b>ترتيب الجروبات</b> · ${ar(table.length)} جروب مشارك`);
    for (let i = 0; i < Math.min(5, table.length); i += 1) {
      lines.push(`${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${ar(i + 1)}.`} ${escapeHtml(table[i].title)} — ${ar(table[i].score)}`);
    }
  } else {
    lines.push('لسه محدش لعب النهاردة.');
  }
  return sendMessage(env, chatId, lines.join('\n'));
}

/** مين اتكلم هنا؟ (بيستخدمه ملوك الكلام بعدين) */
export async function topTalkers(env, chatId, since, limit = 2) {
  return q(
    env,
    'SELECT user_id, COUNT(*) AS n FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL GROUP BY user_id ORDER BY n DESC LIMIT ?',
    [String(chatId), since, limit],
  );
}

void mention;
